# Optimal Automation

[简体中文](optimal-automation.zh-CN.md)

**VeraFlow favors the simplest permitted method that achieves the required outcome reliably and with the lowest reasonable total human effort.** The aim is efficient, reliable collection, transformation, verification, and transfer of information while protecting privacy and preserving appropriate human control. Decide how much automation is justified before investing in it. A direct edit, a shared checklist, or a supported import may meet the need with no VeraFlow setup. The same principle applies to VeraFlow development. A new feature must justify the effort to build, configure, operate, and maintain it compared with simpler existing methods.

## Research foundation

Parasuraman, Sheridan, and Wickens distinguish **information acquisition**, **information analysis**, **decision and action selection**, and **action implementation**. Each function can be assigned a different degree of automation. Their model evaluates effects on human performance first, including mental workload, situation awareness, complacency, and skill degradation. It also evaluates automation reliability and the consequences of decisions and actions. Automation can relieve routine work while creating monitoring, coordination, or recovery work. [Parasuraman, R., Sheridan, T. B., and Wickens, C. D. (2000). _A Model for Types and Levels of Human Interaction with Automation_. IEEE Transactions on Systems, Man, and Cybernetics — Part A: Systems and Humans, 30(3), 286–297. DOI 10.1109/3468.844354](https://doi.org/10.1109/3468.844354) · [Full paper](https://www.cs.uml.edu/~holly/91.550/papers/sheridan-autonomy.pdf)

This methodology is openly documented, research-informed, software-independent, and tailored to multilingual information transfer. It is compatible with established human–automation interaction principles. The six labels and the permission-first decision order are VeraFlow’s practical adaptation. The paper is academic research. Formal standards compliance or certification would require identifying applicable normative requirements and demonstrating conformity.

## Six practical levels

| Level | Method                                                                                                                                                                          | Suitable uses                                                                                                                                                                                                             |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | **Manual Entry（手动填写）**. The operator completes the destination directly.                                                                                                  | Simple or infrequent tasks where preparation costs more than it saves.                                                                                                                                                    |
| 1     | **Structured Information Collection（结构化信息收集）**. Collect, translate, organize, and verify information before presenting prepared answers.                               | Remote or multilingual intake, reusable facts, fewer repeat questions, or preparing answers for another person. A form, an offline VFW questionnaire, Google Forms, or a structured personal record may suffice.          |
| 2     | **Guided Entry（引导式填写）**. Present destination-ready answers in order and help the operator copy values or choose options. The operator controls destination interactions. | Occasional forms, changing interfaces, restrictions on automation, sign-in or verification gates, and multilingual transfers where browser setup would cost more than it saves.                                           |
| 3     | **Human-Assisted Automation（人机协同自动化）**. Automate permitted portions and require explicit human checkpoints.                                                            | Workflows with established handoffs for sign-in, verification, manual navigation, ambiguous decisions, review, or final authorization. Establish what can resume and how to recover at each handoff.                      |
| 4     | **Authorized Browser Automation（经授权的浏览器自动化）**. Perform configured navigation, field population, and readback where each interaction is permitted.                   | Stable, repetitive workflows whose savings justify setup and maintenance. Keep authorization, readback, recovery, and final submission boundaries explicit. Permission to populate a field does not authorize submission. |
| 5     | **Authorized System Integration（经授权的系统集成）**. Use a supported API, connector, structured import, or other authorized system interface.                                 | A reliable machine interface with suitable access. A low-setup import can justify this method even for infrequent work.                                                                                                   |

Use the labels to describe parts of a workflow. They are a taxonomy of approaches with overlapping dimensions. The numbers do not rank autonomy, quality, or development maturity, and they are optional planning vocabulary. An API import can be easier to set up than Guided Entry and can require more human approval than browser automation. One complex form may justify Guided Entry, while automated acquisition can feed fully manual destination entry. Classify PDF and other document transfers by what they actually automate, who permits it, and what review is required. For example, local fillable-PDF population followed by human review and delivery can be described as Level 3 document-based execution.

| Dimension        | What to establish                                                                  |
| ---------------- | ---------------------------------------------------------------------------------- |
| Function         | Acquisition, analysis, decision-making, or execution.                              |
| Execution method | Manual, guided, browser-based, document-based, or system integration.              |
| Autonomy         | How much proceeds independently.                                                   |
| Human oversight  | Who reviews, handles checkpoints, and authorizes actions.                          |
| Permission       | Applicable destination restrictions, disclosure rules, and operator authorization. |
| Verification     | What demonstrates factual accuracy and correct transfer.                           |
| Economics        | Total expected effort and cost over the period of use.                             |

## Decide in this order

1. **Permission and authorization.** Check destination terms, applicable legal and contractual restrictions, the operator’s authority, rights to access and disclose data, technical limits, and permitted integrations. Permission is a constraint. Technical access establishes only that access is possible. When permission is uncertain, use a human-controlled method within verified permissions while resolving the uncertainty.
2. **Reliability, privacy, and safety.** Set accuracy and privacy requirements based on data sensitivity and the effects of errors. Decide how to verify facts against an independent source and confirm what the destination actually received. Specify human review, sign-in and final authorization boundaries, recovery from partial writes, and how to detect duplicate effects. Exclude methods that cannot deliver the required safeguards.
3. **Economics and human effort.** Compare permitted, sufficiently reliable methods over realistic frequency and reuse. Count collection, translation, transformation, execution, review, training, maintenance, and recovery. Account for interface stability and, for a software change, development and dependency costs.
4. **Simplicity and maintainability.** Among comparably effective methods, prefer existing capabilities, supported integrations, portable definitions, deterministic mappings, few dependencies, and clear human control. Consider who will maintain the result.

### Estimate and test the effort

**Total expected effort = initial setup effort + repeated execution effort + maintenance effort + review and recovery effort.** Multiply per-completion effort by expected completions. Where material, itemize collection, translation, transformation, verification, training, and software acquisition once each in the appropriate term. Compare shared costs once or omit them from the incremental comparison. Track machine elapsed time, financial costs, and expected consequences of errors separately from person-minutes. Use measured values when possible, label assumptions, and use ranges when evidence is limited.

Count the time to set up a host, connect a provider, switch machines, and renew consent. Compare one-time setup with work repeated for every task. [Operating VeraFlow](workflow-operations.md)

| Illustrative method |  Setup | Per completion | 5 completions | 50 completions |
| ------------------- | -----: | -------------: | ------------: | -------------: |
| Manual entry        |  0 min |          8 min |        40 min |        400 min |
| Guided Entry        | 10 min |          3 min |        25 min |        160 min |
| Browser automation  | 90 min |          1 min |        95 min |        140 min |

These hypothetical person-minutes assume permission and adequate reliability. They exclude maintenance and any review or recovery effort outside the listed times. The figures are illustrative. Break-even is the extra setup divided by the net per-use savings when those savings are positive and stable. Guided Entry ties manual entry at two completions. Browser automation ties Guided Entry at 40 and becomes cheaper after that under these assumptions. Add recurring maintenance and review before deciding whether the break-even point fits realistic reuse.

1. Establish permission, then specify reliability requirements.
2. Understand the transfer, its destination behavior, and who owns each action. Identify authorized reusable information, reconfirm changing facts, and note missing or application-specific information.
3. Identify feasible methods, estimate total effort for each, and choose the simplest suitable approach.
4. Execute within the established boundaries. Compare observed results with estimates and record lessons. Track setup, follow-up questions avoided, interactions, review, errors, and recovery when measurable. Revisit the choice as frequency, restrictions, or interface stability change.

## Examples

| Situation                                   | Practical choice                                                                                                                                                                        |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One-time room reservation with three fields | Level 0. Open the form and enter the answers directly.                                                                                                                                  |
| Multilingual rental application             | Level 1 to reuse verified facts and ask only missing questions. Add Level 2 where ordered bilingual answers save work. The applicant handles sign-in, sensitive fields, and submission. |
| Website restricts automation                | Level 0 or 2 within permitted use. Prepare values outside the site and let the operator type or paste and review them.                                                                  |
| Frequently changing intake form             | A Level 1 answer sheet and Level 0 entry may outlast a field-by-field guide. Confirm the current questions on each use.                                                                 |
| Repetitive authorized business intake       | Level 4 can cover stable, approved fields and readback, with human review before any separately authorized submission.                                                                  |
| Fillable PDF                                | Use a PDF reader for a one-off. For frequent use, fill mapped form fields from checked data and review the rendered document before delivery.                                           |
| Non-fillable PDF                            | Annotate one copy manually. For a recurring stable layout, a permitted overlay needs page and placement checks, plus visual review for clipping and alignment.                          |
| Supported API or structured import          | Level 5 when the supported write scope, validation, and duplicate handling fit. An operator can approve the import and reconcile its receipt with the prepared record.                  |

## Using VeraFlow today

- For Level 1, use blank forms, selective offline questionnaires, and explicit mappings or transformations. VeraData owns reusable personal data and evidence. VeraFlow can consume authorized selected JSON, reconfirm changing values, collect gaps, and prepare destination-specific output. Authored translations require human review. [Record interoperability](record-interoperability.md)
- For Level 2, use Desktop’s Guided Entry answer sheet. It presents copyable values in order, with manual instructions for choices and checkpoints. The operator controls the destination and reviews the result. A phone note can serve the same purpose where it fits the workflow. [Guided Entry](guided-entry.md)
- For permitted recurring work, the worker supports verification and authorization gates, configured browser navigation and readback, and local fillable or visual PDF output. These cover specific human handoffs. Browser resumption across arbitrary login, verification, and navigation gates remains a future objective. The optional Google Forms integration supports collection. Arbitrary destination APIs require separate supported integrations. [Development state](development-state.md)
