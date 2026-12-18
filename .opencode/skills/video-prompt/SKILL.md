---
name: Video Prompt
description: Inspect timestamped frames and audio when OpenCode rejects native video input.
---

# Video Prompt

1. When only a placeholder or unsupported-video error is visible, locate the exact attachment using the Audio Prompt skill's retrieval steps.
2. Check for `ffmpeg` and `ffprobe`. Probe the duration and streams, then sample about 8–12 evenly spaced frames (fewer for very short clips). Record their timestamps and resize with `scale=768:768:force_original_aspect_ratio=decrease`. Ask before installing missing tools.
3. If there's an audio track, transcribe it with the Audio Prompt skill. Describe what the frames and transcript show, cite relevant timestamps, and flag anything the samples don't establish.
