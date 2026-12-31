# Swarm It (스웜 잇)

[English](README.md) | **한국어**

**"Swarm It"** 이라고 말하면 AI 코딩 에이전트 여럿이 팀을 이뤄 게임, 앱, 웹사이트, 프로그램을 만듭니다. 코딩은 몰라도 됩니다.

> **비공식 프로젝트입니다.** "Swarm It"은 스트리머 xQc(Félix Lengyel)가 2026년 12월 AI로 게임을 만드는 방송에서 만들어 퍼뜨린 유행어입니다. 이 레포는 **xQc 본인이나 그의 팀, AI 회사가 제작, 후원, 승인, 검토한 것이 아닙니다.** 유행어만 빌려 왔고, 이름이 비슷한 다른 프로젝트와도 관계가 없습니다.

## 설치

[Node.js](https://nodejs.org) 18 이상과 [git](https://git-scm.com)이 필요합니다. 터미널에 붙여 넣으세요.

```bash
npx skills add yh928/swarm-it -g
```

컴퓨터에 있는 코딩 에이전트를 찾아 어디에 설치할지 물어봅니다. Vercel Labs의 오픈소스 설치 도구 [`skills`](https://github.com/vercel-labs/skills)를 사용하므로, 스킬 파일 하나로 Claude Code, Codex, Cursor, OpenCode 등 수십 가지 에이전트에 설치됩니다.

| 원하는 것 | 명령 |
| --- | --- |
| 특정 에이전트에만 | `npx skills add yh928/swarm-it -g -a claude-code -a codex` |
| 지원하는 모든 에이전트에 질문 없이 | `npx skills add yh928/swarm-it -g --all` |
| 업데이트 | `npx skills update swarm-it -g` |
| 삭제 | `npx skills remove swarm-it -g` |

설치 도구는 익명 사용 통계를 보냅니다. 끄려면 `--no-telemetry`를 붙이세요.

## 사용

빈 폴더에서 코딩 에이전트를 열고 말하세요.

> Swarm It: 고양이가 심야 편의점을 운영하는 게임

쉬운 질문을 많아야 세 개 하고 시작합니다. "이전 버전으로 돌려줘", "여기서 그만"도 됩니다.

작업 중에는 무슨 일이 벌어지는지 비유로 중계합니다. 예를 들면 *"요리사 둘, 주방도 둘. 남의 국에 소금 칠 일은 없습니다."* 라고 한 뒤 실제로 무슨 뜻인지 바로 풀어 줍니다. 비용, 문제, 선택지는 비유로 돌려 말하지 않고 숫자와 쉬운 말로 알려 줍니다.

## 알아서 해 주는 일

| | |
| --- | --- |
| **코디네이터** | 대표 하나가 계획하고, 일을 나누고, 합치고, 사용자와 대화합니다 |
| **역할 분배** | 제작 담당, 독립된 검토 담당, 테스트 담당. 제작 담당마다 맡은 파일이 달라 서로 덮어쓰지 않습니다 |
| **Git Worktree** | 작업마다 프로젝트 복사본을 자동으로 만들고 치웁니다 |
| **버전 관리** | 실행되는 단계마다 v0.1, v0.2로 저장합니다. 되돌려도 지워지는 것이 없습니다 |
| **Review Loop** | 자동 검사를 먼저 하고, 새 검토자가 최대 3번 봅니다 |
| **뒤집히면 무시** | 같은 요소에 대한 지적이 정반대로 바뀌면 그 요소는 앞으로 지적받지 않습니다 |
| **비용 정지** | 한도에 닿으면 전부 멈추고 묻습니다. 계속, 그대로 두기, 빼기, 마무리 중에 고르면 됩니다 |

### 멈추고 물어보는 때

| | 혼자 | 작은 팀 | 팀 |
| --- | --- | --- | --- |
| 동시에 일하는 에이전트 | 1 | 2 | 3 |
| 에이전트 실행 횟수 | 6 | 14 | 26 |
| 작업 시간 | 60분 | 120분 | 180분 |
| 작업 수 | 2 | 5 | 9 |

이 밖에 한 작업에서 검토 3번, 제작 담당 투입 4번, 연속 검사 실패 3번, 충돌 3번에 이르러도 멈춥니다. 코드가 예전 상태로 되돌아가며 맴돌 때, 같은 문제가 3번 나올 때, 에이전트 셋이 연달아 실패할 때도 마찬가지입니다.

**안전장치일 뿐 청구액 상한은 아닙니다.** 대부분의 에이전트는 실제 비용을 알려 주지 않아서 실행 횟수와 시간으로 셉니다. 스크립트가 한도를 넘는 실행을 거부하지만, 에이전트가 스크립트를 제대로 쓰고 사용자 대신 답하지 않아야 효과가 있습니다. AI 서비스의 결제 한도도 꼭 함께 걸어 두세요.

## 방송에서 일어난 문제와 여기서의 대책

방송은 재미있었고 훌륭한 스트레스 테스트이기도 했습니다. 아래는 기사와 팬 클립에 나온 내용으로, xQc 본인이 확인한 것은 아닙니다.

| 방송에서 | 여기서는 |
| --- | --- |
| 에이전트를 많게는 53개까지 동시에 돌렸고, PC가 멈췄다고 전해집니다. [DataCamp](https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions), [Virtual Uncle](https://virtualuncle.com/xqc-vibe-coding-roblox-claude/) | 동시에 1~3개 |
| Claude 사용량 화면에 추가 사용액 8,215.37달러가 찍혔습니다. 본인이 얼마를 냈는지는 알려지지 않았습니다. [Service Road](https://serviceroad.ca/blog/xqc-ai-agents-cost-and-lessons/) | 한도에 닿으면 사용자가 정할 때까지 정지 |
| Git을 알기 전까지 일부 에이전트가 게임의 옛 버전에서 작업했습니다. [DataCamp](https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions) | 검토 전에 항상 최신 상태로 맞춤 |
| 버그를 설명하다가 옛 빌드를 실행 중이었다는 것을 알아챘습니다. [Learn Vibe Coding From xQc](https://vibecodelikexqc.com/lessons) | 화면에 버전 번호 표시 |
| 3대용 차고에 차가 52대 들어 있었습니다. [같은 페이지](https://vibecodelikexqc.com/lessons) | 요구를 정확한 숫자로 바꿔 검사 |
| 첫 맵이 너무 컸습니다. [DataCamp](https://www.datacamp.com/blog/lessons-from-xqc-vibe-coding-sessions) | 작고 실행되는 버전부터 |

## 연구에 근거했나요?

네, 다만 한계가 있습니다. [evidence.md](skills/swarm-it/references/evidence.md)(영어)에 연구마다 무엇을 밝혔고 무엇은 보여 주지 못하는지 적었습니다. 요약하면 팀은 일이 깔끔하게 나뉠 때 도움이 되고 아니면 오히려 해롭습니다. 에이전트는 몇 개면 충분하고, 토큰은 검토에서 가장 많이 들며, 효과는 대부분 처음 몇 번에 나옵니다. "뒤집히면 무시" 규칙은 설계상의 선택이며 직접 검증한 연구는 없습니다.

## 구성

```
skills/swarm-it/
  SKILL.md              코디네이터가 따르는 지시
  scripts/swarm.mjs     한도, 워크트리, 검토 기록, 버전 (추가 설치 없음)
  references/           비유, 작업 지시서, 분할 예시, 근거
tests/swarm.test.mjs    node --test tests/swarm.test.mjs
```

스크립트는 내 컴퓨터에서만 돌고 아무것도 전송하지 않습니다. 업로드하거나 공개하거나 작업물을 지우지 않습니다.

MIT 라이선스.
