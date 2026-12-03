# Beautiful UI attribution

The Agent uses adapted Beautiful UI source from [Turbo's component repository](https://github.com/TurboKach/ai-native-react-components/tree/05dab2d2b5f1f3e40029776e339a486d70491079/components). The adaptations use the project's Shiro palette, typography, and focus controls. Django and the existing SSE stream provide the real data.

| Upstream component | Local adaptation |
| --- | --- |
| `loading-state.tsx` | `beautiful-ui/LoadingState.tsx` uses the Dots pixel pattern, shimmering label and elapsed time while a request is running. |
| `thinking.tsx` | `AgentProcess.tsx` uses the expandable timeline with user override, server steps and optional DeepSeek reasoning. |
| `streaming-text.tsx` | `beautiful-ui/StreamingText.tsx` and `AgentSources.tsx` use the live cursor, reply action and expandable citations. |
| `chat.tsx` | `beautiful-ui/Chat.tsx` lays out the fixed conversation pane and the right-aligned user bubble. |
| `prompt-bar.tsx` | `beautiful-ui/PromptBar.tsx` and `AgentComposer.tsx` use the expanded prompt layout with the project's thinking, consent and send controls. |
| `sidebar-nav.tsx` | `beautiful-ui/SidebarNav.tsx` and `AgentHistory.tsx` use a shared gliding highlight over real account conversation rows. |
| `task-rows.tsx` | `AgentCapabilities.tsx` uses the divided List treatment for the Agent's actual capabilities. |
| `context-cards.tsx` | `AgentUsagePopover.tsx` uses the compact metadata header and content panel for daily usage. |
| `approval-card.tsx` | `AgentActionCard.tsx` adapts the card body, footer and confirmation mark to Django's proposal and confirmation states. |

The following license comes from the [upstream repository](https://github.com/TurboKach/ai-native-react-components/blob/main/LICENSE).

```text
MIT License

Copyright (c) 2026 Turbo

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:
The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
