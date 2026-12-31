using System.Diagnostics;

namespace AccentSteps.Api.Services;

public sealed class AudioConverter
{
	public const int MaxDurationSeconds = 60;
	private const int SampleRate = 16000;

	private readonly string ffmpeg;

	public AudioConverter(IWebHostEnvironment environment, IConfiguration configuration)
	{
		var executable = OperatingSystem.IsWindows() ? "ffmpeg.exe" : "ffmpeg";
		var localPath = Path.Combine(environment.ContentRootPath, ".tools", executable);
		ffmpeg = configuration["FFmpeg:Path"] ?? (File.Exists(localPath) ? localPath : executable);
	}

	public async Task ConvertToWavAsync(string inputPath, string wavPath, CancellationToken cancellationToken,
		int maxSeconds = MaxDurationSeconds)
	{
		// Select the decoder from the server-generated filename, never the uploaded filename.
		var format = Path.GetExtension(inputPath) switch
		{
			".webm" => "webm",
			".m4a" => "mov",
			".ogg" => "ogg",
			".wav" => "wav",
			".mp3" => "mp3",
			_ => throw new InvalidDataException("Unsupported recording format.")
		};

		var start = new ProcessStartInfo(ffmpeg)
		{
			UseShellExecute = false,
			CreateNoWindow = true,
			ArgumentList =
			{
				"-nostdin", "-hide_banner", "-loglevel", "error", "-xerror", "-abort_on", "empty_output", "-n",
				"-protocol_whitelist", "file", "-f", format, "-i", inputPath,
				"-map", "0:a:0", "-map_metadata", "-1", "-ac", "1",
				// Decode one extra sample to distinguish an overlong take from an exact fit.
				"-af", $"aresample={SampleRate},atrim=end_sample={SampleRate * maxSeconds + 1}",
				"-c:a", "pcm_s16le", "-f", "wav", wavPath
			}
		};

		cancellationToken.ThrowIfCancellationRequested();
		using var process = Process.Start(start) ?? throw new InvalidOperationException("FFmpeg did not start.");
		using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
		timeout.CancelAfter(TimeSpan.FromSeconds(30));
		try
		{
			await process.WaitForExitAsync(timeout.Token);
		}
		catch (OperationCanceledException)
		{
			if (!process.HasExited)
			{
				process.Kill();
				await process.WaitForExitAsync(CancellationToken.None);
			}
			cancellationToken.ThrowIfCancellationRequested();
			throw new TimeoutException("Audio conversion timed out.");
		}

		if (process.ExitCode != 0)
		{
			throw new InvalidDataException("Could not decode the recording.");
		}
	}

	public static bool ExceedsDurationLimit(string wavPath, int maxSeconds = MaxDurationSeconds)
	{
		// Read the mono PCM data chunk written by FFmpeg. WAV header lengths vary.
		using var file = File.OpenRead(wavPath);
		using var reader = new BinaryReader(file);
		file.Position = 12; // RIFF size and WAVE signature
		while (file.Position + 8 <= file.Length)
		{
			var chunk = reader.ReadBytes(4);
			var length = reader.ReadUInt32();
			if (chunk.AsSpan().SequenceEqual("data"u8))
				return length > SampleRate * maxSeconds * sizeof(short);
			file.Position += length + (length & 1);
		}
		throw new InvalidDataException("Missing PCM audio data.");
	}
}
