/**
 * Korean (ko) — the resource set a Korean wrapper selects.
 *
 * Scope, stated honestly: this dictionary covers the product shell and the tool
 * catalogue (everything a person sees before they open a tool pane). The six tool
 * panes themselves still carry Japanese copy in the shared components; translating
 * them is a translation task, not an architecture one, and it is recorded as
 * `ADAPTED (structure) / open (pane copy)` in the Gate B parity matrix rather than
 * claimed as done.
 *
 * Tool brand marks (枝織 / 弥生 …) stay as they are: they identify the tool, the same
 * way the product id does, so a Korean user and a Japanese user mean the same tool
 * by the same mark.
 */

import type { UiDictionary } from './types';

export const ko: UiDictionary = {
  locale: 'ko',
  shell: {
    documentTitle: '{displayName} — 코드·문서 6-in-1 스위트',
    documentDescription:
      '명세서·의사코드·UML·테스트·서식을 지키는 DOCX 왕복·명세서 기반 코드 생성. 여섯 가지 개발 도구를 브라우저 안에서.',
    brandHome: '{displayName} 홈',
    drawerOpen: '워크스페이스 열기',
    drawerClose: '워크스페이스 닫기',
    menuOpen: '메뉴 열기',
    menuTitle: '기타',
    modeAria: '현재 모드: {japanese} {label}. 누르면 도구를 선택할 수 있습니다.',
    modeTitle: '도구(모드) 선택',
    sampleLoaded:
      '{root}/ 를 불러왔습니다(파일 {files}개 · 색인 {indexed}개 · 심볼 {symbols}개). 탐색기에서 파일을 고르면 입력으로 읽어 옵니다.',
    close: '닫기',
    themeToLight: 'Mist Pine(라이트)로 전환',
    themeToDark: 'Deep Cedar(다크)로 전환',
    featureUnavailable: '이 기능은 현재 프로필에서 사용할 수 없습니다.',
  },
  tools: {
    shiori: {
      japanese: '枝織',
      label: '명세서 작성',
      tagline: '소스 코드를 계약 수준의 명세서로 엮습니다.',
      longDescription:
        'TypeScript·JavaScript·Python·Java·Go를 분석해 모듈·타입·시그니처·가드·오류 경로·의존 관계를 뽑아내고, 계약표와 동작 규칙을 Markdown 또는 독립 HTML로 출력합니다.',
    },
    yayoi: {
      japanese: '弥生',
      label: '의사코드',
      tagline: '문법의 잡음을 걷어내고 생각만 남깁니다.',
      longDescription:
        '언어별 표기를 걷어내고 제어 흐름을 읽기 쉬운 의사코드 세 가지 스타일로 출력합니다. 상세·요약 두 단계 깊이와 원본 소스에 대한 줄 단위 대응을 갖춥니다.',
    },
    kozue: {
      japanese: '梢絵',
      label: 'UML 자동 설계',
      tagline: '코드의 모양에 맞는 그림을 스스로 고릅니다.',
      longDescription:
        '소스 구조에서 다섯 가지 UML을 채점해 가장 알맞은 종류와 그 이유를 제시하고, 시퀀스·클래스·상태·액티비티·컴포넌트 다이어그램을 Mermaid로 그립니다. 팬·줌과 SVG/PNG 내보내기를 지원합니다.',
    },
    haruhi: {
      japanese: '春日',
      label: '테스트 생성',
      tagline: '코드에서 필요한 테스트 케이스를 벼립니다.',
      longDescription:
        '소스에서 정상 흐름·경계값·가드 분기·오류 경로를 이끌어 Vitest/Jest·Pytest·JUnit 5·Go testing용 Given/When/Then 골격을 미커버 분기 체크리스트와 함께 출력합니다.',
    },
    kotoha: {
      japanese: '琴葉',
      label: 'DOCX↔MD 왕복',
      tagline: '글은 고치고, 서식은 그대로.',
      longDescription:
        '.docx를 Markdown으로 풀어낼 때 스타일·테마·번호 매기기·머리글·바닥글·미디어·페이지 설정을 스타일 번들로 보존하고, 원래 모습을 지킨 유효한 .docx로 다시 조립합니다.',
    },
    takane: {
      japanese: '貴音',
      label: '명세서→코드',
      tagline: '명세서에서 동작하는 코드의 골격을.',
      longDescription:
        '구조화된 Markdown 명세서에서 타입 선언·함수 시그니처·가드 절·오류 경로·Doc 주석을 갖춘 스캐폴드를 Python·C·C++·MCU용으로 생성합니다. MCU는 고정폭 정수와 정적 버퍼, 상태 코드만 쓰는 임베디드용 C입니다. 枝織의 출력을 그대로 읽을 수 있어 코드→명세서→코드 왕복을 브라우저 안에서 확인할 수 있습니다.',
    },
  },
  artifactTypes: {
    specification: '명세서',
    pseudocode: '의사코드',
    'uml-diagram': 'UML 다이어그램',
    'test-suite': '테스트 스위트',
    'markdown-document': 'Markdown 문서',
    'docx-document': 'DOCX 문서',
    'source-code': '소스 코드',
    'multi-file-package': '다중 파일 패키지',
  },
  warnings: {
    section: '섹션 구분은 원본 그대로 유지됩니다(용지·여백도 그대로).',
    'text-box': '텍스트 상자·도형이 포함된 문단은 원본 그대로 유지됩니다.',
    footnote: '각주가 포함된 문단은 원본 그대로 유지됩니다.',
    endnote: '미주가 포함된 문단은 원본 그대로 유지됩니다.',
    revision: '변경 내용 추적이 포함된 문단은 원본 그대로 유지됩니다.',
    math: '수식은 원본 그대로 유지됩니다.',
    'content-control': '콘텐츠 컨트롤은 원본 그대로 유지됩니다.',
    comment: '메모가 포함된 문단은 원본 그대로 유지됩니다.',
    field: '필드(목차·페이지 번호·메일 병합)가 포함된 문단은 원본 그대로 유지됩니다.',
    drawing: '도형·차트·SmartArt는 원본 그대로 유지됩니다.',
    'floating-image': '떠 있는(앵커) 이미지는 배치를 유지하기 위해 원본 그대로 보존됩니다.',
    'cell-paragraphs': '셀 안의 여러 문단은 한 문단으로 합쳐집니다.',
    'nested-table': '중첩된 표는 원본 그대로 유지됩니다(편집할 수 없습니다).',
    'merged-table': '셀 병합이 있는 표는 원본 그대로 유지됩니다(편집할 수 없습니다).',
    'no-header-row': '머리글 행이 없는 표는 Markdown 사정상 빈 머리글 행을 한 줄 더합니다.',
    bookmark: '책갈피 위치는 재조립 때 사라집니다(본문은 편집할 수 있습니다).',
  },
};
