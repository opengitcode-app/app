---
name: Audio Prompt
description: Transcribe voice notes and audio attachments locally when OpenCode rejects native audio input.
---

# Audio Prompt

1. When only a placeholder or unsupported-audio error is visible, use the local attachment if available. Otherwise, find the exact message ID from the current session/feed and fetch `GET /agent/v1/media/<id>` from its relay. Keep any temporary files in a unique directory under `/tmp/opencode/` and never print bearer tokens.
2. Check for FFmpeg and a local Whisper tool (`whisper`, `whisper-cli`, or Python `faster_whisper`). Decode to 16 kHz mono PCM and transcribe locally. If Faster Whisper cannot open the file, decode with FFmpeg and pass the decoded, normalized samples as a NumPy array.
3. Answer from the transcript, marking uncertain words or inaudible spans. If the tools are missing, ask before installing tools or using a cloud service.
