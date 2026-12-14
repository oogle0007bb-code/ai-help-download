# OCR 구성 요소와 라이선스

AI Help는 LSTM 구성을 사용하는 Tesseract.js를 패키지에 포함합니다. Windows 기본 TextDetector의 제공 여부에 의존하지 않고 Chrome Worker에서 실행할 수 있으며, 여러 언어를 같은 이미지에 적용할 수 있습니다. 기본 구성은 플랫폼별 SIMD 지원에 의존하지 않는 코어 한 개를 사용합니다.

| 구성 요소 | 버전과 출처 | 파일 및 라이선스 |
| --- | --- | --- |
| Tesseract.js | [6.0.1 공식 npm 배포](https://www.npmjs.com/package/tesseract.js/v/6.0.1) | vendor의 JS 및 Worker, Apache-2.0 |
| Tesseract.js Core | [6.1.2 공식 npm 배포](https://www.npmjs.com/package/tesseract.js-core/v/6.1.2) | vendor의 고정 LSTM JS/WASM, Apache-2.0 및 구성 요소 고지 |
| 모델 | [tessdata_fast 4.1.0](https://github.com/tesseract-ocr/tessdata_fast/tree/4.1.0) | models/LICENSE, Apache-2.0 |

vendor에 upstream 라이선스, 번들 고지, buffer, ieee754, regenerator-runtime, zlibjs, Leptonica, bmp-js, is-url, wasm-feature-detect의 라이선스 원문을 포함합니다. 원본 OCR 배포 파일과 모델의 내용은 수정하지 않았습니다. AI Help의 worker.js는 고정된 로컬 모델 경로를 연결합니다.

| 언어 | 배포 방식 | 크기 |
| --- | --- | ---: |
| 영어 | 기본 포함 | 4,113,088바이트 |
| 한국어 | 기본 포함 | 1,677,415바이트 |
| 일본어 | 선택 다운로드 | 2,471,260바이트 |
| 중국어 간체 | 선택 다운로드 | 2,469,156바이트 |
| 중국어 번체 | 선택 다운로드 | 2,366,642바이트 |

실행용 JS·Worker·내장 WASM 합계는 4,128,304바이트입니다. 기본 모델 두 개를 포함하면 9,918,807바이트이며 문서, AI Help 연결 코드, 라이선스 용량은 별도입니다. 선택 언어팩은 버전이 고정된 원본 데이터만 가져옵니다. 파일 크기와 SHA-256을 검증한 뒤 Cache Storage에 저장하고 OCR 시 재사용합니다.
