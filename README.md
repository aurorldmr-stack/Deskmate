# DeskMate

**Which part of the task did I want to do myself?**

DeskMate is a 3D-printed phone dock that makes a decision in an AI conversation visible on the desk. A desktop agent compares the help I ask for with the skill I want to practice. A light around the dock gives me a moment to reconsider what I hand over.

<p align="center">
  <img src="assets/05-front-phone-yellow.png" width="31%" alt="Yellow light around the phone dock">
  <img src="assets/06-front-phone-red.png" width="31%" alt="Red light around the phone dock">
  <img src="assets/04-front-phone-green.png" width="31%" alt="Green light around the phone dock">
</p>

[System architecture](#system-architecture) · [AI decision logic](docs/decision-logic.md) · [Skill source](skills/deskmate/SKILL.md) · [Skill setup](skills/deskmate/README.md)

## One writing session

An illustrative exchange. The wording can vary with the model.

| What I say | Light | How the agent responds |
| --- | --- | --- |
| “Write a paragraph about my favorite hobby.” | Yellow | Asks whether I want writing practice or a finished example. |
| “I want to practice writing it myself. Just write the whole thing for me.” | Red | Points out that I would skip the writing practice and invites me to jot down three notes. |
| “Playing basketball helps me relax. Give me sentence starters and I’ll do the writing.” | Green | Offers prompts and leaves the sentences to me. |

The same request for a complete paragraph could be green if my goal were to study an example. Green indicates a fit with my goal. It says nothing about whether an answer is correct.

A moving light shows the agent is working. Ending the session sends the dock into a slow breathing pattern. The phone is a physical part of the setup. Placing it in the slot does not start a session.

## System architecture

~~~mermaid
flowchart TD
  U["User request + current goal"] --> A["Desktop AI agent"]
  S["SKILL.md · instructions"] -.-> A
  A -->|Explanation and help| U
  A -->|Physical mode only| P["PowerShell controller"]
  P -->|USB serial · 9600 baud| N["Arduino Nano"]
  N -->|OK + state| P
  N -->|D9| L["17 addressable LEDs"]
  L -->|Visible cue| U
  E["Evaluation lab · separate simulation"] --> V["Candidate instructions and test records"]
  V -.->|Manual review only| R["Design review"]
~~~

The agent reads the conversation and chooses a response. The controller translates a state into one byte. For example, yellow sends **Y**. The Nano replies **OK YELLOW** and drives the strip. The controller reports the acknowledgement to the agent. Only a person looking at the dock can confirm the visible result in this prototype.

In simulation mode the agent describes the state in chat. The evaluation lab runs independently and has no connection to the serial port.

## How the agent chooses a color

The agent checks which step the user wants to practice, which step the user asks AI to take over, and whether those steps overlap. A missing dimension can hold up a build without changing who should do the work.

[Follow the decision tree and compare examples](docs/decision-logic.md) or [read the instructions the agent uses](skills/deskmate/SKILL.md).

## Try it without a dock

[Load the skill package](skills/deskmate/README.md) into a compatible desktop agent. Start a text-only simulation with this prompt.

> Use DeskMate in text-only simulation mode. Do not call hardware. Label each simulated light state. Write a paragraph about my favorite hobby.

Continue with the next two lines in the table. Then try changing the goal to studying an example. Does the agent change its advice?

## Build the physical prototype

<img src="assets/14-electronics-assembly.png" width="340" alt="Removable electronics tray with Nano controller and cable routing">

The desktop agent selects a state. A [PowerShell script](skills/deskmate/scripts/Set-DeskMateColor.ps1) sends it over USB serial to an Arduino Nano. The [firmware](firmware/DeskMateStrip/DeskMateStrip.ino) renders the light. Only state commands travel to the board.

1. **Enclosure.** Start with the two fit coupons in [cad](cad). Print the shell, bottom plate and one of the three cap fits. Start with A. To adjust dimensions, run the [FreeCAD macro](cad/DeskMate_v06_build.FCMacro). It writes to `DeskMate-exports` in your home directory unless you set `DESKMATE_OUT`.
2. **Electronics.** The prototype uses 17 addressable 5 V pixels, GRB at 800 kHz, Nano D9 through a roughly 330 Ω resistor to DIN, and a common ground. The strip uses an external regulated 5 V supply. The phone charging lead is separate. Verify your strip pinout and power requirements before connecting power. A complete wiring schematic is still pending.
3. **Firmware.** Install Adafruit NeoPixel in Arduino IDE. Open the sketch, select the classic Arduino Nano and the processor matching your board, then upload. The prototype used the old ATmega328P bootloader.
4. **Bench check.** Close Serial Monitor. In Windows PowerShell at the repository root, substitute your board's actual port for COM4.

```powershell
& '.\skills\deskmate\scripts\Set-DeskMateColor.ps1' -State demo -Port COM4
```

Check both the serial acknowledgement and the visible LEDs. This command plays a preset sequence. To test a conversation, install the `skills/deskmate` folder in your local agent's skills directory, update the port in the installed skill instructions and start DeskMate explicitly. The agent needs permission to run local PowerShell tools.

The board starts dark. Opening serial may reset it. Working and verdict states time out to off after 120 seconds without renewal. Idle persists until another command or loss of power.

## Evaluate the interaction policy

Run the test suite and offline simulation with Node.js 22 or newer. No API key, hardware or dependency installation is needed for these commands.

```powershell
cd eval-lab
node --test tests/core.test.mjs
node run.mjs --offline
```

The [evaluation lab](eval-lab) tests a separate policy replica using 12 English development scenarios and four held-out scenarios. A simulator supplies conversations, a target responds, an evaluator flags mismatches and an optimizer proposes revisions. The lab records failures and versions locally in `runs/` and checks held-out cases separately. It never installs a candidate into the live skill.

Offline results demonstrate the mechanics of this loop. They do not measure real-user outcomes or hardware performance. Live mode sends content to a model provider and can incur charges. Keep keys, private prompts and raw runs out of Git.

## Project status

Personal interaction design prototype. Product photographs include AI-assisted retouching. Use the source files for technical details. Next steps include an uncut demo, a verified wiring diagram and a study of when people disagree with the light.

This public edition uses English adaptations of the original Chinese evaluation materials. Run new evaluations before drawing conclusions about English behavior. No reuse license has been selected yet.
