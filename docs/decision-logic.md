# How DeskMate chooses a light

[Project overview](../README.md) · [Agent instructions](../skills/deskmate/SKILL.md)

The desktop model applies a written policy each turn. This diagram summarizes the intended behavior. The model can misread a goal, so users can correct it or leave evaluation at any time.

~~~mermaid
flowchart TD
  A["Read the latest turn in context"] --> B{"Active task for evaluation?"}
  B -->|No| C["Handle the request without a verdict"]
  B -->|Yes| W["Working · moving warm white"]
  W --> D{"Does AI replace the exact step the user wants to practice or judge?"}
  D -->|Yes| R["Red · offer a smaller step for the user"]
  D -->|No clear conflict| F{"Is there enough evidence that this division of work fits?"}
  F -->|Unclear| Y["Yellow · ask one question"]
  F -->|Yes| G["Green · provide the agreed help"]
  R --> N["Reassess on the next user turn"]
  Y --> N
  G --> N
  classDef red fill:#ffe0de,stroke:#b93431,color:#471819
  classDef yellow fill:#fff1bf,stroke:#99721c,color:#483200
  classDef green fill:#d5f6e8,stroke:#197451,color:#12362c
  class R red
  class Y yellow
  class G green
~~~

## Change one detail

Hold the request constant. **“Write the whole paragraph for me.”**

| What the user has already said | Decision | Example response |
| --- | --- | --- |
| Only the deadline is known. | Yellow | “Are you practicing writing or looking for an example to study?” |
| “I want to practice composing each sentence myself.” | Red | “Writing every sentence for you would skip that practice. Could you start with one thing you enjoy about basketball?” |
| “I want a sample to compare with my own draft.” | Green | “You already have a draft to compare against. Here’s a sample…” |

A reply of “Okay” leaves an open question unanswered. The same reply can accept a concrete proposal such as “I’ll suggest topics and you’ll write the sentences.” A change in color should follow a change in evidence.

## When to leave the lights neutral

- End the session or stop evaluation → send **I** for a four-second breathing cycle. An explicit lights-off request sends **O**.
- Troubleshooting or greetings → answer directly. The lab can record **none**, which has no serial command.
- A port failure → report the unavailable light and continue in chat. Keep the task judgment separate.
- On boot the board is dark. **W**, **R**, **Y** and **G** expire after 120 seconds without renewal. **I** persists until another command or power loss.

## Check the behavior

Try the three contexts above in separate text-only sessions. Record the user's goal, the delegated step, the selected color and the response. Flag a failure if the agent invents a commitment, writes the paragraph while asking for clarification, or treats green as proof of learning. The [test scenarios](../eval-lab/scenarios.json) cover additional cases including corrections and changes of goal.
