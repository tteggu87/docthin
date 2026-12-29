<p align="center">
  <img src="assets/banner.webp" alt="docthin — Slim Paperthin Skills Adapted for DocTology" width="100%" />
</p>

<p align="center">
  <strong><a href="https://github.com/LilMGenius/paperthin">LilMGenius/paperthin</a>에서 꼭 필요한 20개 스킬만 선별해 <a href="https://github.com/tteggu87/DocTology">DocTology</a>(<code>repo-docs</code>) 워크플로에 맞게 다듬은 초경량 에이전트 스킬 셋</strong>
</p>

<p align="center">
  <a href="README.en.md">English</a> ·
  <a href="#왜-docthin인가">왜 docthin인가</a> ·
  <a href="#워크플로-구조">워크플로 구조</a> ·
  <a href="#20개-스킬-카탈로그">20개 스킬</a> ·
  <a href="#paperthin-대비-변경점">변경점</a> ·
  <a href="#설치-및-사용법">설치 및 사용</a> ·
  <a href="#업스트림-동기화">업스트림 동기화</a>
</p>

<p align="center">
  <a href="https://github.com/tteggu87/docthin/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/tteggu87/docthin/ci.yml?style=flat-square&label=CI" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/Skills-20%20%2F%2045-14B8A6?style=flat-square" alt="20 of 45 Skills" />
  <img src="https://img.shields.io/badge/Paired%20with-DocTology%20repo--docs-4F46E5?style=flat-square" alt="Paired with DocTology repo-docs" />
  <img src="https://img.shields.io/badge/Upstream-paperthin%20(MIT)-111827?style=flat-square" alt="Upstream paperthin" />
  <img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 20+" />
  <img src="https://img.shields.io/badge/License-MIT-6366F1?style=flat-square" alt="MIT License" />
</p>

---

**docthin**은 오픈소스 스킬 모음인 [LilMGenius/paperthin](https://github.com/LilMGenius/paperthin) (45개 스킬)을 그대로 올렸을 때 생기는 **시스템 프롬프트 비대화**와 **메모리·문서화 시스템 이중화**를 해결하기 위해 만든 개인 최적화 포크입니다.

[DocTology](https://github.com/tteggu87/DocTology)의 `repo-docs-intelligence-bootstrap`이 이미 **결정적 문서 동기화·게이트·교훈 원장(`harness.yaml`, `lessons.yaml`, `docs/evidence/`, `wiki/`)**을 담당하므로, `docthin`은 paperthin에서 그와 겹치지 않는 **사고(Thinking)·검증(Review)·정리(Cleanup)·실제 표면 루프(Drive Loop)** 20개만 가져와 `repo_docs.py`와 자연스럽게 맞물리도록 패치했습니다.

---

## 왜 docthin인가

| 문제 (원본 45개 전체 설치 시) | `docthin`의 해법 (20개 선별 + 4개 패치) |
| --- | --- |
| `.re0/` 원장(`re0-memo`, `re0-plan`)과 `repo-docs` 메모리가 이중으로 쌓임 | `re0-memo`·`re0-plan`·`ssotize` 등 중복 스킬 25개 제거 |
| `sip` 리뷰가 `ssotize`를 호출해 `repo-docs`의 `impact`/`drift`와 충돌 | `sip`이 `repo_docs.py review-packet`·`impact`·`drift`와 `demock`을 직접 연동 |
| `re0-loop`가 별도 `.re0/iteration/` 메모와 4k단어 `re0-work`에 묶여 무거움 | `re0-loop`를 `repo_docs.py loop` 위에 얹어 **실제 표면 Drive + `/hate` + keep/iterate/restart**만 집중 |
| 복귀 브리핑 `recap0`·다음 행동 `nba`가 사라진 `re0-memo`/`re0-work`를 찾음 | `recap0`·`nba`가 `docs/evidence/`·`lessons.yaml`·`wiki/_meta/log.md`·`state/repo_docs_loop.json`에서 라이브 상태를 읽도록 패치 |

---

## 워크플로 구조

`docthin`의 사고·리뷰 스킬과 `DocTology`의 `repo_docs.py` 결정적 게이트가 한 흐름으로 이어집니다.

```mermaid
flowchart LR
  A["01 사전 게이트<br/>readback · scopechk<br/>factchk · elon"] --> B["02 설계 · 사고<br/>macrothink · multithink<br/>crossthink · whychk"]
  B --> C["03 구현 · 전술 루프<br/>repo_docs.py orient / impact<br/>repo_docs.py loop start|step"]
  C --> D["04 구현 후 리뷰 · 정리<br/>sip (review-packet · drift · demock)<br/>debloat · re0-style · re0"]
  D --> E["05 전략 루프 · 복귀<br/>re0-loop (실제 표면 Drive · /hate)<br/>recap0 · nba · gate --finalize"]
  E -. "keep / iterate / restart" .-> C
```

---

## 20개 스킬 카탈로그

> **호출 방식**: `auto`는 조건에 맞으면 에이전트가 자동 호출할 수 있는 스킬, `user`는 사용자가 `/스킬명`으로 직접 호출할 때만 실행되는 스킬(`disable-model-invocation: true`)입니다.

### 1. 사전 게이트 (4)
작업에 들어가기 전 요구사항·범위·사실·필요성을 먼저 잠급니다.

| 스킬 | 호출 | 설명 |
| --- | :---: | --- |
| `readback` | `auto` | 착수 전 이해한 의도·제약·완료 조건을 짧게 되물어 오해를 차단 |
| `scopechk` | `auto` | 스킬·모듈·문서·규칙이 대상 저장소·패키지의 기존 스코프에 속하는지 배치(placement)를 판정 |
| `factchk` | `auto` | 외부 사실·버전·API·수치 주장을 근거로 검증 |
| `elon` | `auto` | 요구사항을 의심하고 삭제 → 단순화 → 가속 → 자동화 순으로 군살 제거 |

### 2. 설계 · 사고 (4)
터널 시야를 깨고 대안을 비교·검증합니다.

| 스킬 | 호출 | 설명 |
| --- | :---: | --- |
| `macrothink` | `user` | 당면 방향의 터널 시야를 새 판독 팬아웃으로 점검하거나 더 큰 스케일로 재검토 |
| `crossthink` | `auto` | 한 프레임에 갇혔을 때 먼 도메인 5개 이상에서 작동하는 메커니즘을 차용해 대안과 깨지는 조건을 도출 |
| `multithink` | `user` | 이미 수집된 독립 판독 결과를 다수결 없이 인용 증거만으로 교차 판정하고 원문을 보존 (`segments.mjs`) |
| `whychk` | `user` | 옵션을 고른 직후 문맥 없는 새 세션이 가장 날카로운 빈틈을 1개씩 질문 |

### 3. 구현 후 리뷰 · 정리 (8)
구현 직후 편향을 걷어내고 결함·가짜 구현·AI slop·스타일 드리프트를 정리합니다.

| 스킬 | 호출 | 상태 | 설명 |
| --- | :---: | :---: | --- |
| `sip` | `auto` | **patched** | `review-packet`·`shower`·`factchk`·`mandela`·`impact`/`drift`·`demock`·`detool`·`re0` 통합 리뷰 |
| `shower` | `auto` | upstream | 세션 맥락을 뗀 제로-컨텍스트 콜드 리드로 명확성 점검 |
| `mandela` | `auto` | upstream | 벤치마크·지표·실험 수치가 실제 측정과 일치하는지 검증 |
| `demock` | `auto` | upstream | 초록 테스트 뒤에 숨은 mock·stub·삼켜진 에러·개발용 폴백 탐지 (`scan.mjs`) |
| `debloat` | `auto` | upstream | 초록 테스트를 잠근 상태에서 코드 AI slop과 장황한 문서 패딩 제거 |
| `re0-style` | `auto` | upstream | 변경된 diff만 레포 기존 포맷터·린터·인접 파일 컨벤션에 정렬 (`scope.mjs`) |
| `re0` | `auto` | upstream | 수정 흔적이 덕지덕지 붙은 문서를 처음부터 쓴 v0처럼 정리 (`unwrap.mjs`) |
| `detool` | `auto` | upstream | 이식성·도구 중립성을 주장하는 문서에서 특정 스택 종속 표현 제거 |

### 4. 전략 루프 · 복귀 (4)
긴 프로젝트에서 실제 표면 검증과 방향 전환(Keep / Iterate / Restart)을 관리합니다.

| 스킬 | 호출 | 상태 | 설명 |
| --- | :---: | :---: | --- |
| `re0-loop` | `auto` | **patched** | `repo-docs loop` 위에 실제 표면 Drive·교훈 승격·`/hate`·Keep/Iterate/Restart 판단을 레이어링 |
| `recap0` | `auto` | **patched** | 공백 후 복귀 시 라이브 파일·git·`repo-docs` 기록 기반으로 한 화면(25줄) 브리핑 |
| `hate` | `user` | upstream | 다음 계획의 핵심 가정을 적대적으로 공격해 가장 싼 반증 실험을 설계 |
| `nba` | `auto` | **patched** | `repo-docs` 라이브 상태·루프 기록을 읽고 레버리지가 가장 큰 단 하나의 다음 행동(Next Best Action) 도출 |

---

## paperthin 대비 변경점

### 핵심 패치 4종
1. **`skills/depth/sip/SKILL.md`**
   - `repo-docs` 저장소에서는 `repo_docs.py review-packet`을 먼저 실행해 변경 표면과 `completeness_gaps`를 `shower`에 전달하며, Claude Code의 full-gate 변경에서는 읽기 전용 `@agent-docthin:repo-docs-reviewer`로 독립 심사를 위임할 수 있습니다.
   - 제거된 `ssotize` 대신 읽기 전용 `repo_docs.py impact` + `drift`로 문서 일관성·드리프트를 점검합니다(비 `repo-docs` 저장소에서는 인접 문서 대조로 폴백).
   - 라이브 코드·폴백·설정 변경 시 `demock`을 실행해 테스트를 통과하는 가짜 구현을 걸러냅니다.
2. **`skills/coil/re0-loop/SKILL.md`**
   - `re0-memo`와 `.re0/iteration/` 원장을 제거하고 `docs/plans/`, `docs/evidence/`, `intelligence/policies/harness.yaml`, `lessons.yaml`, `wiki/analyses/`, `wiki/_meta/log.md`를 단일 메모리로 사용합니다.
   - 전술 체크 루프는 `repo_docs.py loop start/step --verify-impacted`와 `gate --finalize`에 위임하고, 실제 표면 Drive·`/hate` 인간 핸드오프·`keep / iterate / restart` 인라인 판단을 유지합니다.
3. **`skills/coil/recap0/SKILL.md`**
   - `re0-memo` 조회 부분을 `docs/evidence/`, `intelligence/policies/lessons.yaml`, `wiki/_meta/log.md`로 교체해 `repo-docs` 저장소에서 바로 동작합니다.
4. **`skills/coil/nba/SKILL.md`**
   - `re0-memo`·`re0-work` 참조를 제거하고 `docs/plans/`, `docs/CURRENT_STATE.md`, `state/repo_docs_loop.json`, `intelligence/policies/lessons.yaml`, `docs/evidence/`, `wiki/_meta/log.md`를 읽어 `re0-loop` 사이클(`DISTILL`, `FINALIZE / VERSION`, `restart`) 기준으로 단일 다음 행동을 도출합니다.

<details>
<summary><strong>원본 paperthin(45개)에서 제외한 25개 스킬과 이유 보기</strong></summary>

- **DocTology(`repo-docs`)와 역할 중복**: `re0-memo`, `re0-plan`, `re0-work`, `re0-workflow`, `paperthin`, `ssotize`, `ssotize-local`, `backprop`
- **paperthin 자체 배포·관리·튜토리얼용**: `re0-readme`, `re0-release`, `re0-upgrade`, `re0-merge`, `re0-tutorial`, `re0-watch`, `re0-git`, `re0-squash`
- **특수 목적·저빈도 유틸리티**: `aim`, `autobahn`, `dedash`, `dedot`, `deid`, `labelchk`, `modelchk`, `re0-import`, `re0-order`

</details>

---

## 설치 및 사용법

### 설치

**Claude Code / Cursor 플러그인**
이 저장소 루트에 `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.cursor-plugin/plugin.json`과 Claude Code 전용 훅(`hooks/hooks.json`)·서브에이전트(`agents/repo-docs-reviewer.md`)가 함께 포함되어 있습니다.

```bash
git clone https://github.com/tteggu87/docthin.git
claude --plugin-dir ./docthin
```

#### Claude Code 전용 훅 & 리뷰어 서브에이전트 (로컬 최적화)
`docthin`을 Claude Code 플러그인으로 로드하면 `DocTology`(`repo-docs`) 마커(`docs/CURRENT_STATE.md`, `intelligence/policies/harness.yaml` 등)가 있는 저장소에서만 조용히 동작하는 3종 훅과 읽기 전용 리뷰어가 자동 등록됩니다(비 `repo-docs` 저장소나 Fast path 작업에서는 무음 통과, `hooks/run.mjs`를 통해 macOS/Linux/Windows Python 3을 자동 탐색하며 미설치 시 fail-open).

| 컴포넌트 | 트리거 | 동작 |
| --- | --- | --- |
| `hooks/stop_loop_gate.py` | `Stop` (`timeout: 130s`) | `state/repo_docs_loop.json`이 `running`일 때만 `loop step --verify-impacted` 실행 (`gate_blocked(4)`면 자동 재개, `stuck_loop(6)`·`max_rounds` 도달·라운드 정체 시 정지 후 `steer` 안내) |
| `hooks/precommit_gate.py` | `PreToolUse` (`Bash`, `timeout: 100s`) | 멀티라인·전역 플래그·`git -C` 대상 디렉터리까지 판별해 인라인/HEREDOC `wip:`·`[skip-gate]`·`fast_path`는 통과, **Full path 변경이거나 활성 루프 중일 때만 `gate --verify-finalized` 강제** |
| `hooks/compact_reorient.py` | `SessionStart` (`compact`, `timeout: 15s`) | 컴팩션 직후 `AGENTS.md`·`docs/CURRENT_STATE.md`·활성 `loop`·영수증 상태를 3줄 이내로 재주입 |
| `agents/repo-docs-reviewer.md` | `@agent-docthin:repo-docs-reviewer` | `disallowedTools`로 직접 쓰기 도구(`Edit`/`Write`/`NotebookEdit`)를 차단하고 읽기 전용 `Bash` 규칙으로 `repo_docs.py review-packet`을 독립 심사 |

**Codex / `skills.sh` 호환 에이전트**
각 스킬 디렉터리에 `SKILL.md`와 `agents/openai.yaml`이 함께 들어 있어 `skills/` 하위 폴더를 그대로 연결하거나 설치할 수 있습니다.

### 실전 추천 조합

| 상황 | 추천 흐름 |
| --- | --- |
| 착수 전 요구사항·범위 확인 | `readback` → `scopechk` → `factchk` → `elon` |
| 설계·아키텍처 고민 | `/macrothink` 또는 `/multithink` → `crossthink` → `/whychk` |
| 구현 완료 후 셀프 리뷰 & 정리 | `sip` → `debloat` → `re0-style` |
| 장기 프로젝트 멀티 랩 운영 | `re0-loop` (내부에서 `repo-docs loop` + 실제 표면 Drive + `/hate`) |
| 며칠 만에 프로젝트 복귀 | `recap0` → `nba` |

### 로컬 검증

외부 의존성 없이 Node.js 20+와 Python 3 표준 라이브러리만으로 20개 스킬의 프런트매터·트리거 문구·`openai.yaml` 동기화·매니페스트 일치·스킬 호출 DAG 무순환성·플러그인 훅/에이전트 유효성과 번들 테스트(95개)를 검증합니다.

```bash
npm run check
npm test
```

---

## 업스트림 동기화

패치된 4개 스킬(`sip`, `re0-loop`, `recap0`, `nba`)을 제외한 나머지 16개 스킬은 원본 [LilMGenius/paperthin](https://github.com/LilMGenius/paperthin)에서 그대로 최신화할 수 있습니다.

```bash
git remote add upstream https://github.com/LilMGenius/paperthin.git
git fetch upstream main
git checkout upstream/main -- skills/<perspective>/<skill-name> # e.g. skills/depth/demock, skills/mesh/multithink
npm run check && npm test
```

---

## 라이선스 및 출처

- MIT License ([LICENSE](./LICENSE), [NOTICE](./NOTICE))
- Upstream: [LilMGenius/paperthin](https://github.com/LilMGenius/paperthin) (built on [mattpocock/skills](https://github.com/mattpocock/skills), MIT License)
- Designed to pair with: [tteggu87/DocTology](https://github.com/tteggu87/DocTology) (`repo-docs-intelligence-bootstrap`)
