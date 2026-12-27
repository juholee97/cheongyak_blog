# PDF 쪽별 글자를 JSON으로 찍는다: {"pages": [...]}. zip/notice_text.mjs가 부른다(2026-12-27)
# tools/ocr_venv/Scripts/python.exe -I zip/pdf_text.py 파일.pdf
import json
import sys

import pymupdf

pymupdf.TOOLS.mupdf_display_errors(False)  # 경고가 표준 출력에 섞이면 JSON이 깨진다
with pymupdf.open(sys.argv[1], filetype="pdf") as doc:
    if doc.needs_pass:
        sys.exit("암호가 걸린 PDF")
    # 줄바꿈과 이어진 공백은 한 칸으로(data/notice_text의 다른 파일과 같은 꼴)
    pages = [" ".join(doc[i].get_text().split()) for i in range(min(len(doc), 200))]
print(json.dumps({"pages": pages}))  # 한글은 \u로 나가서 콘솔 글자표와 상관없다
