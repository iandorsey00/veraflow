use crate::{protocol::*, transport, FIXTURE_TARGET};
use sha2::{Digest, Sha256};
use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use subtle::ConstantTimeEq;

const OFFER_LIFETIME: Duration = Duration::from_secs(5 * 60);
const OPERATION_LIFETIME: Duration = Duration::from_secs(45);
const POLL_LIFETIME: Duration = Duration::from_secs(4);

fn random_hex<const N: usize>() -> io::Result<String> {
    let mut bytes = [0_u8; N];
    getrandom::fill(&mut bytes).map_err(|_| io::Error::other("random_provider"))?;
    use std::fmt::Write;
    let mut value = String::with_capacity(N * 2);
    for byte in bytes {
        write!(&mut value, "{byte:02x}").expect("string write");
    }
    Ok(value)
}

fn digest(value: &str) -> String {
    format!("{:x}", Sha256::digest(value.as_bytes()))
}

struct PairCode {
    digest: String,
    deadline: Instant,
    attempts: u8,
}

struct Claim {
    operation: String,
    started: Instant,
}

struct Offer {
    draft: Draft,
    document: String,
    deadline: Instant,
    claim: Option<Claim>,
    used_write: bool,
    candidate: Option<Observation>,
}

impl Offer {
    fn matches(&self, request: &str, document: &str) -> bool {
        self.draft.binding.request_id == request && self.document == document
    }
    fn claimed(&self, operation: &str) -> bool {
        self.claim.as_ref().is_some_and(|claim| {
            claim.operation == operation && claim.started.elapsed() < OPERATION_LIFETIME
        })
    }
}

struct State {
    credential_path: PathBuf,
    credential: Option<String>,
    code: Option<PairCode>,
    connected: Option<(String, Instant)>,
    offer: Option<Offer>,
    lookup: Option<LookupOffer>,
}

struct LookupOffer {
    request: Lookup,
    document: Option<(String, Instant)>,
    readback: Option<serde_json::Value>,
    tab_ready: bool,
}

impl LookupOffer {
    fn on_document(&self, document: &str) -> bool {
        self.document
            .as_ref()
            .is_some_and(|(id, seen)| id == document && seen.elapsed() < POLL_LIFETIME)
    }
}
impl State {
    fn prune(&mut self) {
        if self
            .lookup
            .as_ref()
            .is_some_and(|offer| !offer.request.valid())
        {
            self.lookup = None;
        }
        if self
            .offer
            .as_ref()
            .is_some_and(|offer| offer.deadline <= Instant::now() && offer.candidate.is_none())
        {
            self.offer = None;
        }
        if let Some(offer) = self.offer.as_mut() {
            if offer
                .claim
                .as_ref()
                .is_some_and(|claim| claim.started.elapsed() >= OPERATION_LIFETIME)
            {
                offer.claim = None;
            }
        }
    }

    fn pair(&mut self, code: &str) -> io::Result<Option<String>> {
        let Some(pending) = &mut self.code else {
            return Ok(None);
        };
        if pending.deadline <= Instant::now() || pending.attempts >= 5 {
            self.code = None;
            return Ok(None);
        }
        pending.attempts += 1;
        if !hex(code, 12) || !bool::from(pending.digest.as_bytes().ct_eq(digest(code).as_bytes())) {
            return Ok(None);
        }
        let token = random_hex::<32>()?;
        let credential = digest(&token);
        transport::write_private(&self.credential_path, credential.as_bytes())?;
        self.credential = Some(credential);
        self.code = None;
        self.connected = None;
        self.offer = None;
        self.lookup = None;
        Ok(Some(token))
    }

    fn process(&mut self, envelope: Envelope) -> Reply {
        let Envelope {
            version,
            seq,
            command,
        } = envelope;
        let status = |value| Reply::status(seq, value);
        if version != 1 {
            return status("unsupported_version");
        }
        self.prune();
        if let Command::Pair { code } = &command {
            return match self.pair(code) {
                Ok(Some(credential)) => Reply {
                    credential: Some(credential),
                    ..status("paired")
                },
                Ok(None) => status("pairing_required"),
                Err(_) => status("pairing_unavailable"),
            };
        }
        let authorized = command
            .credential()
            .filter(|token| hex(token, 64))
            .zip(self.credential.as_ref())
            .is_some_and(|(token, verifier)| {
                bool::from(digest(token).as_bytes().ct_eq(verifier.as_bytes()))
            });
        if !authorized {
            return status("pairing_required");
        }

        if let Command::Poll {
            target_id,
            document,
            lookup_document,
            ..
        } = command
        {
            if target_id != FIXTURE_TARGET {
                return status("wrong_target");
            }
            self.connected = document
                .filter(|id| document_id(id))
                .map(|id| (id, Instant::now()));
            if let Some(offer) = &mut self.lookup {
                offer.document = lookup_document
                    .filter(|id| document_id(id))
                    .map(|id| (id, Instant::now()));
                if offer.document.is_some() && offer.readback.is_none() {
                    return Reply {
                        lookup: Some(offer.request.clone()),
                        ..status("lookup_available")
                    };
                }
            }
            let Some((doc, _)) = &self.connected else {
                return status("bind_ticket_tab");
            };
            return match self.offer.as_ref().filter(|offer| &offer.document == doc) {
                Some(offer) if offer.candidate.is_none() && offer.claim.is_none() => Reply {
                    draft: Some(offer.draft.clone()),
                    can_apply: Some(!offer.used_write),
                    ..status("draft_available")
                },
                _ => status("connected"),
            };
        }
        if let Command::AcknowledgeLookupTab {
            document,
            request_id,
            ..
        } = &command
        {
            let Some(offer) = &mut self.lookup else {
                return status("stale_request");
            };
            if offer.request.request_id != *request_id
                || offer.request.reuse_tab != Some(true)
                || !offer.on_document(document)
            {
                return status("stale_operation");
            }
            offer.tab_ready = true;
            return status("lookup_tab_ready");
        }
        if let Command::ReturnLookup {
            document, readback, ..
        } = command
        {
            let Some(offer) = &mut self.lookup else {
                return status("stale_request");
            };
            if !offer.on_document(&document) || !offer.request.matches(&readback) {
                return status("stale_operation");
            }
            if offer
                .readback
                .as_ref()
                .is_some_and(|saved| saved != readback.as_ref())
            {
                return status("stale_operation");
            }
            offer.readback = Some(*readback);
            return status("received");
        }
        let Some(offer) = &mut self.offer else {
            return status("stale_request");
        };
        match command {
            Command::Claim {
                request_id,
                document,
                operation_id,
                read_only,
                ..
            } if offer.matches(&request_id, &document)
                && uuid(&operation_id)
                && offer.claim.is_none()
                && offer.candidate.is_none()
                && (!offer.used_write || read_only) =>
            {
                offer.used_write = true;
                offer.claim = Some(Claim {
                    operation: operation_id,
                    started: Instant::now(),
                });
                status("claimed")
            }
            Command::Check {
                request_id,
                document,
                operation_id,
                ..
            } if offer.matches(&request_id, &document) && offer.claimed(&operation_id) => {
                status("claimed")
            }
            Command::Return {
                document,
                observation,
                ..
            } if offer.document == document && offer.draft.binding == observation.binding => {
                if offer.candidate.as_ref() == Some(&observation) {
                    return status("received");
                }
                if offer.candidate.is_some()
                    || !offer.claimed(&observation.operation_id)
                    || !observation.valid()
                {
                    return status("stale_operation");
                }
                offer.claim = None;
                offer.candidate = Some(observation);
                status("received")
            }
            Command::Stop {
                request_id,
                document,
                operation_id,
                ..
            } if offer.matches(&request_id, &document) && offer.claimed(&operation_id) => {
                offer.claim = None;
                status("stopped")
            }
            _ => status("stale_operation"),
        }
    }
}

pub struct Broker {
    state: Arc<Mutex<State>>,
    _listener: transport::Listener,
}

impl Broker {
    pub fn start(credentials: &Path) -> io::Result<Self> {
        let credential_path = transport::credential_path(credentials)?;
        let listener = transport::listen()?;
        let credential = transport::read_private(&credential_path)?.filter(|value| hex(value, 64));
        let state = Arc::new(Mutex::new(State {
            credential_path,
            credential,
            code: None,
            connected: None,
            offer: None,
            lookup: None,
        }));
        let requests = state.clone();
        let listener = listener.run(move |envelope| {
            let seq = envelope.seq;
            requests
                .lock()
                .map(|mut state| state.process(envelope))
                .unwrap_or_else(|_| Reply::status(seq, "desktop_unavailable"))
        })?;
        Ok(Self {
            state,
            _listener: listener,
        })
    }

    pub fn pair_code(&self) -> Result<String, &'static str> {
        let code = random_hex::<6>().map_err(|_| "ticketBridgeUnavailable")?;
        let mut state = self.state.lock().map_err(|_| "ticketBridgeUnavailable")?;
        state.code = Some(PairCode {
            digest: digest(&code),
            deadline: Instant::now() + OFFER_LIFETIME,
            attempts: 0,
        });
        Ok(code)
    }

    pub fn view(&self) -> Result<View, &'static str> {
        let mut state = self.state.lock().map_err(|_| "ticketBridgeUnavailable")?;
        state.prune();
        let offer = &state.offer;
        Ok(View {
            paired: state.credential.is_some(),
            connected: state
                .connected
                .as_ref()
                .is_some_and(|(_, last)| last.elapsed() < POLL_LIFETIME),
            request_id: offer
                .as_ref()
                .map(|offer| offer.draft.binding.request_id.clone()),
            observation: offer.as_ref().and_then(|offer| offer.candidate.clone()),
            lookup: state.lookup.as_ref().map(|offer| offer.request.clone()),
            linked_readback: state
                .lookup
                .as_ref()
                .and_then(|offer| offer.readback.clone()),
            lookup_tab_ready: state.lookup.as_ref().is_some_and(|offer| offer.tab_ready),
            status: match offer {
                None => "idle",
                Some(offer) if offer.candidate.is_some() => "received",
                Some(offer) if offer.claim.is_some() => "applying",
                Some(offer) if offer.used_write => "inspect",
                Some(_) => "available",
            },
        })
    }

    pub fn publish_lookup(&self, request: Lookup) -> Result<(), &'static str> {
        let mut state = self.state.lock().map_err(|_| "ticketBridgeUnavailable")?;
        if !request.valid() {
            return Err("invalidTicketExchange");
        }
        state.prune();
        if state.offer.is_some() || state.lookup.is_some() {
            return Err("ticketBridgeBusy");
        }
        if state.credential.is_none() {
            return Err("ticketBridgeDisconnected");
        }
        state.lookup = Some(LookupOffer {
            request,
            document: None,
            readback: None,
            tab_ready: false,
        });
        Ok(())
    }

    pub fn publish(&self, draft: Draft) -> Result<(), &'static str> {
        let mut state = self.state.lock().map_err(|_| "ticketBridgeUnavailable")?;
        if !draft.valid() {
            return Err("invalidTicketExchange");
        }
        state.prune();
        if state.lookup.is_some()
            || state
                .offer
                .as_ref()
                .is_some_and(|offer| offer.claim.is_some())
        {
            return Err("ticketBridgeBusy");
        }
        let Some((doc, last)) = &state.connected else {
            return Err("ticketBridgeDisconnected");
        };
        if last.elapsed() >= POLL_LIFETIME {
            return Err("ticketBridgeDisconnected");
        }
        state.offer = Some(Offer {
            draft,
            document: doc.clone(),
            deadline: Instant::now() + OFFER_LIFETIME,
            claim: None,
            used_write: false,
            candidate: None,
        });
        Ok(())
    }

    pub fn revoke(&self, request: &str) -> Result<(), &'static str> {
        let mut state = self.state.lock().map_err(|_| "ticketBridgeUnavailable")?;
        if state
            .offer
            .as_ref()
            .is_some_and(|offer| offer.draft.binding.request_id == request)
        {
            state.offer = None;
        }
        if state
            .lookup
            .as_ref()
            .is_some_and(|offer| offer.request.request_id == request)
        {
            state.lookup = None;
        }
        Ok(())
    }

    pub fn unpair(&self) -> Result<(), &'static str> {
        let mut state = self.state.lock().map_err(|_| "ticketBridgeUnavailable")?;
        match fs::remove_file(&state.credential_path) {
            Ok(()) => {}
            Err(err) if err.kind() == io::ErrorKind::NotFound => {}
            Err(_) => return Err("ticketBridgeUnavailable"),
        }
        state.credential = None;
        state.code = None;
        state.connected = None;
        state.offer = None;
        state.lookup = None;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const DOCUMENT: &str = "c915a2615dba48eba5031ee820a4b691";
    const OTHER_DOCUMENT: &str = "c915a2615dba48eba5031ee820a4b692";
    const REQUEST: &str = "00000000-0000-0000-0000-000000000003";
    const OPERATION: &str = "00000000-0000-0000-0000-000000000004";
    const TOKEN: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

    fn fixture(path: PathBuf) -> (State, serde_json::Value) {
        let binding = json!({
            "caseId": "00000000-0000-0000-0000-000000000001",
            "detailId": "00000000-0000-0000-0000-000000000002",
            "requestId": REQUEST,
            "targetId": FIXTURE_TARGET,
            "serial": "DEMO-0147",
            "issuedAt": now_ms()
        });
        let draft: Draft = serde_json::from_value(json!({
            "format": "veraflow-ticket-draft", "version": 1,
            "binding": binding,
            "fields": {
                "customerName":"Ari Example", "region":"Northern zone",
                "country":"Fictional United States", "customerState":"California (CA)",
                "assignee":"Robin.Example"
            }
        }))
        .unwrap();
        assert!(draft.valid());
        let state = State {
            credential_path: path,
            credential: Some(digest(TOKEN)),
            code: None,
            connected: None,
            lookup: None,
            offer: Some(Offer {
                draft,
                document: DOCUMENT.into(),
                deadline: Instant::now() + OFFER_LIFETIME,
                claim: None,
                used_write: false,
                candidate: None,
            }),
        };
        (state, binding)
    }

    fn process(state: &mut State, mut body: serde_json::Value) -> Reply {
        if body.get("credential").is_none() && body["type"] != "pair" {
            body["credential"] = json!(TOKEN);
        }
        state.process(
            serde_json::from_value(json!({
                "version": 1, "seq": 1, "command": body
            }))
            .unwrap(),
        )
    }

    fn claim(document: &str, read_only: bool) -> serde_json::Value {
        json!({
            "type":"claim", "requestId": REQUEST, "document": document,
            "operationId": OPERATION, "readOnly": read_only
        })
    }

    #[test]
    fn lookup_requires_the_current_authorized_document_and_exact_list_evidence() {
        let folder = tempfile::tempdir().unwrap();
        let (mut state, binding) = fixture(folder.path().join("paired.sha256"));
        state.offer = None;
        let request = json!({
            "requestId": REQUEST, "caseId": binding["caseId"], "targetId": FIXTURE_TARGET,
            "issuedAt": now_ms(), "ticketNumber": "DEMO-TK-7401", "reuseTab": true
        });
        state.lookup = Some(LookupOffer {
            request: serde_json::from_value(request.clone()).unwrap(),
            document: None,
            readback: None,
            tab_ready: false,
        });
        let poll = |document| {
            json!({
                "type": "poll", "targetId": FIXTURE_TARGET, "lookupDocument": document
            })
        };
        let mut readback = json!({
            "targetId": FIXTURE_TARGET, "ticketNumber": "DEMO-TK-7401",
            "pathId": "fixture-created-k6p8d", "observedAt": now_ms(),
            "lookup": { "request": request, "list": {
                "ticketNumber": "DEMO-TK-7401", "pathId": "fixture-created-k6p8d",
                "observedAt": request["issuedAt"]
            } }
        });
        let send = |document, readback| {
            json!({
                "type": "returnLookup", "document": document, "readback": readback
            })
        };
        assert_eq!(
            process(&mut state, poll(DOCUMENT)).status,
            "lookup_available"
        );
        assert_eq!(
            process(&mut state, poll(OTHER_DOCUMENT)).status,
            "lookup_available"
        );
        let acknowledge = |document, request| {
            json!({
                "type": "acknowledgeLookupTab", "document": document, "requestId": request
            })
        };
        assert_eq!(
            process(&mut state, acknowledge(DOCUMENT, REQUEST)).status,
            "stale_operation"
        );
        assert_eq!(
            process(&mut state, acknowledge(OTHER_DOCUMENT, OPERATION)).status,
            "stale_operation"
        );
        assert!(!state.lookup.as_ref().unwrap().tab_ready);
        assert_eq!(
            process(&mut state, acknowledge(OTHER_DOCUMENT, REQUEST)).status,
            "lookup_tab_ready"
        );
        assert!(state.lookup.as_ref().unwrap().tab_ready);
        assert_eq!(
            process(&mut state, send(DOCUMENT, readback.clone())).status,
            "stale_operation"
        );
        let valid_list = readback["lookup"]["list"].take();
        assert_eq!(
            process(&mut state, send(OTHER_DOCUMENT, readback.clone())).status,
            "stale_operation"
        );
        readback["lookup"]["list"] = valid_list;
        readback["ticketNumber"] = json!("DEMO-TK-7402");
        assert_eq!(
            process(&mut state, send(OTHER_DOCUMENT, readback.clone())).status,
            "stale_operation"
        );
        readback["ticketNumber"] = json!("DEMO-TK-7401");
        assert_eq!(
            process(&mut state, send(OTHER_DOCUMENT, readback.clone())).status,
            "received"
        );
        assert_eq!(
            process(&mut state, send(OTHER_DOCUMENT, readback.clone())).status,
            "received"
        );
        assert_eq!(state.lookup.unwrap().readback, Some(readback));
    }

    #[test]
    fn requires_pairing_and_keeps_the_reviewed_draft_bound_to_one_document() {
        let folder = tempfile::tempdir().unwrap();
        let (mut state, _) = fixture(folder.path().join("paired.sha256"));
        let poll =
            |document| json!({ "type":"poll", "targetId": FIXTURE_TARGET, "document": document });
        let mut unpaired = poll(DOCUMENT);
        unpaired["credential"] = json!("b".repeat(64));
        assert_eq!(process(&mut state, unpaired).status, "pairing_required");
        assert_eq!(
            process(&mut state, poll(DOCUMENT)).status,
            "draft_available"
        );
        assert_eq!(
            process(&mut state, poll(OTHER_DOCUMENT)).status,
            "connected"
        );
        assert_eq!(
            process(&mut state, claim(OTHER_DOCUMENT, false)).status,
            "stale_operation"
        );
        assert_eq!(
            process(&mut state, claim(DOCUMENT, false)).status,
            "claimed"
        );
        assert_eq!(
            process(&mut state, claim(DOCUMENT, false)).status,
            "stale_operation"
        );
    }

    #[test]
    fn cancels_stale_operations_and_deduplicates_readback() {
        let folder = tempfile::tempdir().unwrap();
        let (mut state, binding) = fixture(folder.path().join("paired.sha256"));
        assert_eq!(
            process(&mut state, claim(DOCUMENT, false)).status,
            "claimed"
        );
        let check = json!({"type":"check", "requestId": REQUEST, "document": DOCUMENT, "operationId": OPERATION });
        assert_eq!(process(&mut state, check.clone()).status, "claimed");
        let mut stop = check.clone();
        stop["type"] = json!("stop");
        assert_eq!(process(&mut state, stop).status, "stopped");
        assert_eq!(process(&mut state, check.clone()).status, "stale_operation");
        assert_eq!(
            process(&mut state, claim(DOCUMENT, false)).status,
            "stale_operation"
        );
        assert_eq!(process(&mut state, claim(DOCUMENT, true)).status, "claimed");
        let returned = json!({
            "type": "return", "document": DOCUMENT,
            "observation": {
                "format": "veraflow-ticket-observation", "version": 1, "binding": binding,
                "operationId": OPERATION, "observedAt": now_ms(),
                "source": "visible-ticket-field", "salesModel": "Juniper J-42"
            }
        });
        let mut wrong = returned.clone();
        wrong["observation"]["binding"]["detailId"] = json!("00000000-0000-0000-0000-000000000007");
        assert_eq!(process(&mut state, wrong).status, "stale_operation");
        assert_eq!(process(&mut state, returned.clone()).status, "received");
        assert_eq!(process(&mut state, returned.clone()).status, "received");
        let mut conflicting = returned.clone();
        conflicting["observation"]["salesModel"] = json!("Another model");
        assert_eq!(process(&mut state, conflicting).status, "stale_operation");
        state.offer = None;
        assert_eq!(process(&mut state, returned).status, "stale_request");
    }

    #[test]
    fn persists_only_a_verifier_and_consumes_the_pairing_code() {
        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("paired.sha256");
        let (mut state, _) = fixture(path.clone());
        state.credential = None;
        state.code = Some(PairCode {
            digest: digest("0123456789ab"),
            deadline: Instant::now() + OFFER_LIFETIME,
            attempts: 0,
        });
        let pair = json!({"type":"pair","code":"0123456789ab"});
        let reply = process(&mut state, pair.clone());
        let token = reply.credential.unwrap();
        assert_eq!(reply.status, "paired");
        assert_eq!(fs::read_to_string(path).unwrap(), digest(&token));
        assert_eq!(process(&mut state, pair).status, "pairing_required");
    }
}

#[cfg(all(test, windows))]
#[test]
fn native_windows_pipe_round_trip_and_pairing_reuse() {
    let scratch = tempfile::tempdir().unwrap();
    let credentials = scratch.path().join("ticket-bridge");
    let device = "c915a2615dba48eba5031ee820a4b691";
    let call = |command| {
        transport::transact(&Envelope {
            version: 1,
            seq: 1,
            command,
        })
        .unwrap()
    };
    let broker = Broker::start(&credentials).unwrap();
    let code = broker.pair_code().unwrap();
    let pairing = call(Command::Pair { code });
    assert_eq!(pairing.status, "paired");
    let credential = pairing.credential.unwrap();
    let poll = || Command::Poll {
        lookup_document: None,
        credential: credential.clone(),
        target_id: FIXTURE_TARGET.into(),
        document: Some(device.into()),
    };
    assert_eq!(call(poll()).status, "connected");
    assert!(broker.view().unwrap().connected);
    drop(broker);
    let restarted = Broker::start(&credentials).unwrap();
    assert!(restarted.view().unwrap().paired);
    assert_eq!(call(poll()).status, "connected");
    restarted.unpair().unwrap();
    assert_eq!(call(poll()).status, "pairing_required");
}
