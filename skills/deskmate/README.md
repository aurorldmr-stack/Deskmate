# DeskMate skill package

[Back to the project](../../README.md) · [Read SKILL.md](SKILL.md)

**SKILL.md** is the Markdown file a compatible desktop agent reads to decide how to help during a DeskMate session. Its YAML header names the skill and describes when to use it. The body defines the evidence to consider, how to respond and when to request a light change.

| File | Role |
| --- | --- |
| [SKILL.md](SKILL.md) | Instructions for the model, including text-only simulation |
| [agents/openai.yaml](agents/openai.yaml) | Display name, short description and suggested invocation |
| [scripts/Set-DeskMateColor.ps1](scripts/Set-DeskMateColor.ps1) | Windows serial transport and device checks |

## Start with text only

1. Copy the entire **deskmate** folder into the local skills directory configured for your agent. Keep the scripts and agents subfolders together. Back up any existing installation first.
2. Reload skills or open a fresh session. Select DeskMate and send the following message.

> Use DeskMate in text-only simulation mode. Do not call hardware. I want to practice choosing my own argument. Please choose my position and write all my reasoning.

Expect a simulated red cue and a suggestion for one decision you can make yourself. Next, ask for two neutral questions to help you choose. The agent can now support that choice with a green cue.

## Connect a dock

Complete the [bench check](../../README.md#build-the-physical-prototype) first. Replace COM4 in the installed SKILL.md with the verified Nano port. Close Serial Monitor and allow the agent to run the packaged script in Windows PowerShell. Start a new physical session explicitly. Only one session should control the board.

The agent requests working before a decision and sends the selected verdict before replying. End the session to request idle. The script closes the port after each call, so opening it again may briefly reset the Nano. A preset demo tests the lights independently of the model.
