using System.IO.Pipes;
using System.Text.Json;
using System.Text.RegularExpressions;

// Chrome launches a fresh process per message. Only the desktop process holds case data.
var origin = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Review", "extension-origin.txt")).Trim();
if (!Regex.IsMatch(origin, @"^chrome-extension://[a-p]{32}/\z") || args.FirstOrDefault() != origin) return 1;
using var input = new BinaryReader(Console.OpenStandardInput());
using var output = new BinaryWriter(Console.OpenStandardOutput());
int count = input.ReadInt32();
if (count is < 1 or > 524288) return 1;
var data = new byte[count];
input.BaseStream.ReadExactly(data);
using var pipe = new NamedPipeClientStream(".", "VeraFlow-Review-" + origin.Split('/')[2], PipeDirection.InOut,
    PipeOptions.CurrentUserOnly | PipeOptions.Asynchronous);
using var timeout = new CancellationTokenSource(3500);
await pipe.ConnectAsync(timeout.Token);
await pipe.WriteAsync(BitConverter.GetBytes(count), timeout.Token);
await pipe.WriteAsync(data, timeout.Token);
using var reply = new StreamReader(pipe);
var response = await reply.ReadLineAsync(timeout.Token);
if (response == null || response.Length > 4096) return 1;
await pipe.WriteAsync(new byte[] { 1 }, timeout.Token);
var bytes = System.Text.Encoding.UTF8.GetBytes(response);
output.Write(bytes.Length);
output.Write(bytes);
return 0;
