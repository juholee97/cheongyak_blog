"""블로그 헬퍼 — 흩어진 블로그 실행기(.bat)·관리 화면 링크를 한 창의 버튼으로 묶는다.

  pythonw blog_helper.py                 창 띄우기 (켤 때 티스토리 로그인 상태를 한 번 확인)
  python blog_helper.py --check          창 없이 buttons.json 점검 (경로·url·중복 라벨), 0 = 통과 / 1 = 문제
  python blog_helper.py --smoke [초]     창을 띄웠다가 몇 초 뒤 스스로 닫음 (상태 확인은 하지 않음)
  python blog_helper.py --screenshot 파일 [--wait-status]
                                         창을 띄워 그림으로 저장하고 닫음 (--wait-status = 상태 확인 끝날 때까지 기다림)

버튼 목록은 같은 폴더 buttons.json. .bat는 원본을 고치지 않고 그 작업 폴더에서 새 콘솔 창으로 실행한다.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

HERE = Path(__file__).resolve().parent
BUTTONS = HERE / "buttons.json"
KINDS = {"bat", "cmd", "url", "log"}
URL_RE = re.compile(r"^https?://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:\d+)?(/\S*)?$")
ANSI_RE = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
CREATE_NO_WINDOW = 0x08000000
CREATE_NEW_CONSOLE = 0x00000010


def load_config():
    with open(BUTTONS, encoding="utf-8") as f:
        return json.load(f)


def button_cwd(b):
    if b.get("cwd"):
        return Path(b["cwd"])
    if b.get("kind") == "bat" and b.get("path"):
        return Path(b["path"]).parent
    return HERE


def missing_reason(b):
    """버튼을 실행할 수 없으면 이유 문자열, 되면 None."""
    kind = b.get("kind")
    if kind == "url":
        return None if URL_RE.match(b.get("url", "")) else "url 형식 틀림"
    cwd = button_cwd(b)
    if not cwd.is_dir():
        return f"작업 폴더 없음: {cwd}"
    if kind == "bat":
        p = Path(b.get("path", ""))
        if not p.is_file():
            return f"파일 없음: {p}"
        return None
    if kind == "cmd":
        cmd = b.get("command") or []
        if not cmd:
            return "command 비어 있음"
        if not shutil.which(cmd[0]):
            return f"프로그램 없음: {cmd[0]}"
        for r in b.get("requires", []):
            if not (cwd / r).is_file():
                return f"파일 없음: {cwd / r}"
        return None
    if kind == "log":
        files = b.get("files") or []
        if not files:
            return "files 비어 있음"
        if not any((cwd / f).is_file() for f in files):
            return "로그 파일 없음"
        return None
    return f"모르는 종류: {kind}"


# ---------------------------------------------------------------- --check

def run_check():
    problems, lines = [], []
    try:
        cfg = load_config()
    except Exception as e:  # noqa: BLE001
        print(f"FAIL buttons.json 읽기 실패: {e}")
        return 1
    labels = {}
    total = 0
    for cat in cfg.get("categories", []):
        name = cat.get("name") or "(이름 없음)"
        btns = cat.get("buttons") or []
        if not btns:
            problems.append(f"[{name}] 버튼 없음")
        lines.append(f"[{name}]")
        for b in btns:
            total += 1
            label = b.get("label", "").strip()
            kind = b.get("kind")
            if not label:
                problems.append(f"[{name}] 라벨 없는 버튼")
            if label in labels:
                problems.append(f"중복 라벨: {label} ({labels[label]} / {name})")
            labels[label] = name
            if kind not in KINDS:
                problems.append(f"{label}: 종류 {kind!r} 는 {sorted(KINDS)} 중 하나여야 함")
                continue
            if not b.get("desc"):
                problems.append(f"{label}: 설명(desc) 없음")
            if kind == "bat" and not str(b.get("path", "")).lower().endswith(".bat"):
                problems.append(f"{label}: path가 .bat가 아님")
            if b.get("status") and b["status"] not in cfg.get("status", {}):
                problems.append(f"{label}: status {b['status']!r} 가 status 목록에 없음")
            if kind == "log":
                cwd = button_cwd(b)
                absent = [f for f in b.get("files", []) if not (cwd / f).is_file()]
                if absent:
                    lines.append(f"  참고 {label}: 아직 없는 로그 {absent}")
            why = missing_reason(b)
            target = b.get("url") or b.get("path") or " ".join(b.get("command", [])) or ", ".join(b.get("files", []))
            if why:
                problems.append(f"{label}: {why}")
                lines.append(f"  FAIL {label} — {why}")
            else:
                lines.append(f"  ok   {label} ({kind}) {target}")
    for key, st in cfg.get("status", {}).items():
        cmd = st.get("command") or []
        if not cmd or not shutil.which(cmd[0]):
            problems.append(f"status {key}: 프로그램 없음 {cmd[:1]}")
        elif len(cmd) > 1 and not (Path(st.get("cwd", HERE)) / cmd[1]).is_file():
            problems.append(f"status {key}: 파일 없음 {cmd[1]}")
    if not shutil.which("pythonw"):
        problems.append("pythonw 를 PATH에서 찾지 못함 (바로가기 실행에 필요)")
    print("\n".join(lines))
    print(f"\n버튼 {total}개, 분류 {len(cfg.get('categories', []))}개")
    if problems:
        print("FAIL 문제 %d건:" % len(problems))
        for p in problems:
            print("  - " + p)
        return 1
    print("PASS 모든 경로·url·라벨 정상")
    return 0


# ---------------------------------------------------------------- GUI

def run_gui(smoke_secs=None, screenshot=None, wait_status=False):
    import tkinter as tk
    from tkinter import messagebox, ttk
    from tkinter.scrolledtext import ScrolledText

    try:  # 선명한 글씨 (고해상도 화면)
        import ctypes
        ctypes.windll.shcore.SetProcessDpiAwareness(1)
    except Exception:  # noqa: BLE001
        pass

    cfg = load_config()
    root = tk.Tk()
    root.title("블로그 헬퍼 — 티스토리 · 우리의 집 · 네이버 블로그 · 통계")
    root.configure(bg="#f4f5f7")
    sw, sh = root.winfo_screenwidth(), root.winfo_screenheight()
    w, h = min(1080, sw - 80), min(1120, sh - 90)
    root.geometry(f"{w}x{h}+{max(20, (sw - w) // 2)}+{max(20, (sh - h) // 3)}")
    root.minsize(720, 560)

    F = "Malgun Gothic"
    style = ttk.Style(root)
    try:
        style.theme_use("vista")
    except tk.TclError:
        pass
    style.configure("Act.TButton", font=(F, 10, "bold"), padding=(10, 5))
    style.configure("Url.TButton", font=(F, 10), padding=(10, 5))

    BG, CARD, MUTED, LINE = "#f4f5f7", "#ffffff", "#6b7280", "#e3e5e8"
    status_vars = {}
    busy = {"n": 0}

    # --- 상단 상태줄
    top = tk.Frame(root, bg="#1f2937")
    top.pack(fill="x")
    tk.Label(top, text="블로그 헬퍼", font=(F, 12, "bold"), fg="white", bg="#1f2937").pack(side="left", padx=(14, 18), pady=8)
    status_labels = {}
    for key, st in cfg.get("status", {}).items():
        lab = tk.Label(top, text=f"{st.get('label', key)}: 확인 전", font=(F, 10, "bold"), fg="#d1d5db", bg="#374151", padx=10, pady=3)
        lab.pack(side="left", pady=8, padx=(0, 8))
        status_labels[key] = lab
    hint = tk.Label(top, text="", font=(F, 9), fg="#9ca3af", bg="#1f2937")
    hint.pack(side="right", padx=14)

    # --- 아래 출력 글상자
    bottom = tk.Frame(root, bg=BG)
    bottom.pack(side="bottom", fill="x", padx=12, pady=(0, 10))
    head = tk.Frame(bottom, bg=BG)
    head.pack(fill="x")
    tk.Label(head, text="결과", font=(F, 10, "bold"), bg=BG, fg="#111827").pack(side="left")
    out = ScrolledText(bottom, height=7, font=("Consolas", 9), wrap="word", bg="#111827", fg="#e5e7eb",
                       insertbackground="white", relief="flat", padx=8, pady=6)
    out.pack(fill="x")
    out.tag_configure("head", foreground="#93c5fd")
    out.tag_configure("ok", foreground="#86efac")
    out.tag_configure("bad", foreground="#fca5a5")
    ttk.Button(head, text="지우기", command=lambda: out.delete("1.0", "end")).pack(side="right")

    def write(text, tag=None):
        out.insert("end", text, tag)
        out.see("end")

    def safe_write(text, tag=None):
        root.after(0, write, text, tag)

    # --- 스크롤되는 버튼 영역
    wrap = tk.Frame(root, bg=BG)
    wrap.pack(fill="both", expand=True, padx=(12, 0), pady=10)
    canvas = tk.Canvas(wrap, bg=BG, highlightthickness=0)
    vbar = ttk.Scrollbar(wrap, orient="vertical", command=canvas.yview)
    inner = tk.Frame(canvas, bg=BG)
    win = canvas.create_window((0, 0), window=inner, anchor="nw")
    canvas.configure(yscrollcommand=vbar.set)
    canvas.pack(side="left", fill="both", expand=True)
    vbar.pack(side="right", fill="y")
    inner.bind("<Configure>", lambda e: canvas.configure(scrollregion=canvas.bbox("all")))
    canvas.bind("<Configure>", lambda e: canvas.itemconfigure(win, width=e.width - 12))

    def on_wheel(e):
        if canvas.winfo_height() < inner.winfo_reqheight():
            canvas.yview_scroll(int(-e.delta / 120), "units")
    canvas.bind_all("<MouseWheel>", on_wheel)

    # --- 동작
    def set_status(key, code, text=None):
        st = cfg["status"][key]
        lab = status_labels[key]
        name = st.get("label", key)
        meaning = st.get("codes", {}).get(str(code))
        if code is None:
            lab.configure(text=f"{name}: {text or '확인 중…'}", bg="#374151", fg="#d1d5db")
        elif code == 0:
            lab.configure(text=f"{name}: {meaning or '정상'}", bg="#15803d", fg="white")
        elif meaning:
            lab.configure(text=f"{name}: {meaning}", bg="#b91c1c", fg="white")
        else:
            lab.configure(text=f"{name}: 확인 실패 (코드 {code})", bg="#b45309", fg="white")

    def run_capture(label, command, cwd, timeout, status_key=None, quiet=False):
        def work():
            busy["n"] += 1
            if status_key:
                root.after(0, set_status, status_key, None, "확인 중…")
            if not quiet:
                safe_write(f"\n▶ {label}  ({' '.join(command)})\n", "head")
            try:
                exe = shutil.which(command[0]) or command[0]
                p = subprocess.run([exe] + list(command[1:]), cwd=str(cwd), capture_output=True,
                                   timeout=timeout, creationflags=CREATE_NO_WINDOW)
                text = (p.stdout + p.stderr).decode("utf-8", "replace")
                text = ANSI_RE.sub("", text).strip()
                code = p.returncode
            except subprocess.TimeoutExpired:
                text, code = f"{timeout}초 안에 끝나지 않아 멈춤", -1
            except Exception as e:  # noqa: BLE001
                text, code = f"실행 실패: {e}", -1
            if status_key:
                root.after(0, set_status, status_key, code)
            if quiet:
                safe_write(f"[{label}] {text.splitlines()[-1] if text else ''} (코드 {code})\n", "ok" if code == 0 else "bad")
            else:
                safe_write((text + "\n") if text else "")
                safe_write(f"끝 — 코드 {code}\n", "ok" if code == 0 else "bad")
            busy["n"] -= 1
        threading.Thread(target=work, daemon=True).start()

    def show_log(b):
        cwd = button_cwd(b)
        n = int(b.get("lines", 30))
        write(f"\n▶ {b['label']}\n", "head")
        for f in b["files"]:
            p = cwd / f
            if not p.is_file():
                write(f"── {f}: 없음\n", "bad")
                continue
            from datetime import datetime
            mtime = datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d %H:%M")
            with open(p, "rb") as fh:
                fh.seek(0, 2)
                size = fh.tell()
                fh.seek(max(0, size - 200_000))
                data = fh.read().decode("utf-8", "replace")
            tail = [ANSI_RE.sub("", ln).rstrip() for ln in data.splitlines()[-n:]]
            write(f"── {f}  (마지막 기록 {mtime}, 끝 {len(tail)}줄)\n", "head")
            write(("\n".join(tail) if any(tail) else "(비어 있음)") + "\n")

    def launch(b):
        why = missing_reason(b)
        if why:
            messagebox.showwarning("실행할 수 없음", f"{b['label']}\n{why}")
            return
        if b.get("confirm") and not messagebox.askyesno("확인", b["confirm"], icon="warning"):
            write(f"\n✕ {b['label']} — 취소함\n", "bad")
            return
        kind = b["kind"]
        try:
            if kind == "url":
                webbrowser.open(b["url"])
                write(f"\n▶ {b['label']} — 브라우저로 열기 {b['url']}\n", "head")
            elif kind == "bat":
                path = b["path"]
                flags = CREATE_NEW_CONSOLE if b.get("console", True) else CREATE_NO_WINDOW
                subprocess.Popen(["cmd.exe", "/c", path] + list(b.get("args", [])),
                                 cwd=str(button_cwd(b)), creationflags=flags)
                where = "새 창에서" if b.get("console", True) else "창 없이"
                write(f"\n▶ {b['label']} — {where} 실행 {path}\n", "head")
            elif kind == "cmd":
                run_capture(b["label"], b["command"], button_cwd(b), int(b.get("timeout", 60)), b.get("status"))
            elif kind == "log":
                show_log(b)
        except Exception as e:  # noqa: BLE001
            write(f"\n✕ {b['label']} 실행 실패: {e}\n", "bad")

    # --- 툴팁 (마우스를 올리면 실행 대상 표시)
    tip = {"w": None}

    def show_tip(widget, text):
        hide_tip()
        x, y = widget.winfo_rootx() + 8, widget.winfo_rooty() + widget.winfo_height() + 4
        t = tk.Toplevel(widget)
        t.wm_overrideredirect(True)
        t.wm_geometry(f"+{x}+{y}")
        tk.Label(t, text=text, font=(F, 9), bg="#fffbe6", fg="#111827", relief="solid", bd=1,
                 padx=6, pady=3, justify="left", wraplength=520).pack()
        tip["w"] = t

    def hide_tip(_e=None):
        if tip["w"] is not None:
            tip["w"].destroy()
            tip["w"] = None

    # --- 분류별 칸
    COLS = 3
    for cat in cfg.get("categories", []):
        card = tk.Frame(inner, bg=CARD, highlightbackground=LINE, highlightthickness=1)
        card.pack(fill="x", pady=(0, 10), padx=(0, 6))
        tk.Label(card, text=cat["name"], font=(F, 11, "bold"), bg=CARD, fg="#111827", anchor="w").grid(
            row=0, column=0, columnspan=COLS, sticky="w", padx=12, pady=(10, 4))
        for c in range(COLS):
            card.grid_columnconfigure(c, weight=1, uniform="col")
        for i, b in enumerate(cat.get("buttons", [])):
            r, c = divmod(i, COLS)
            cell = tk.Frame(card, bg=CARD)
            cell.grid(row=r + 1, column=c, sticky="nsew", padx=10, pady=(2, 10))
            why = missing_reason(b)
            mark = {"url": " ↗", "log": "", "cmd": "", "bat": ""}.get(b.get("kind"), "")
            text = b["label"] + mark + ("  (파일 없음)" if why else "")
            btn = ttk.Button(cell, text=text, style="Url.TButton" if b.get("kind") == "url" else "Act.TButton",
                             command=lambda b=b: launch(b))
            btn.pack(fill="x")
            if why:
                btn.state(["disabled"])
            desc = tk.Label(cell, text=b.get("desc", ""), font=(F, 8), bg=CARD, fg="#9ca3af" if why else MUTED,
                            anchor="w", justify="left")
            desc.pack(fill="x", pady=(3, 0))
            desc.bind("<Configure>", lambda e, d=desc: d.configure(wraplength=max(120, e.width - 4)))
            target = why or b.get("url") or b.get("path") or " ".join(b.get("command", [])) or ", ".join(b.get("files", []))
            if b.get("confirm"):
                target += "\n(누르면 확인창이 먼저 뜸)"
            btn.bind("<Enter>", lambda e, w=btn, t=target: show_tip(w, t))
            btn.bind("<Leave>", hide_tip)

    write("버튼을 누르면 .bat는 새 창에서, 링크는 브라우저에서 열립니다. 짧은 확인·로그는 여기에 나옵니다.\n")

    # --- 켤 때 상태 확인
    auto_keys = [k for k, st in cfg.get("status", {}).items() if st.get("auto")]
    if smoke_secs is None and (screenshot is None or wait_status):
        for k in auto_keys:
            st = cfg["status"][k]
            run_capture(f"{st.get('label', k)} 로그인 상태(켤 때 자동)", st["command"], Path(st["cwd"]),
                        int(st.get("timeout", 60)), k, quiet=True)

    if smoke_secs is not None:
        hint.configure(text=f"점검 모드 — {smoke_secs}초 뒤 닫힘")
        root.after(int(smoke_secs * 1000), root.destroy)

    if screenshot:
        def snap(tries=0):
            if wait_status and busy["n"] > 0 and tries < 120:
                root.after(1000, snap, tries + 1)
                return
            root.lift()
            root.attributes("-topmost", True)
            root.update()
            root.after(600, grab)

        def grab():
            from PIL import ImageGrab
            x, y = root.winfo_rootx(), root.winfo_rooty()
            img = ImageGrab.grab(bbox=(x, y, x + root.winfo_width(), y + root.winfo_height()), all_screens=True)
            img.save(screenshot)
            print(f"saved {screenshot} {img.size}")
            root.destroy()
        root.after(1500, snap)

    root.mainloop()
    return 0


def main(argv):
    if sys.stdout is None or sys.stderr is None:  # pythonw: 콘솔 없음 → 출력은 버림
        sys.stdout = sys.stderr = open(os.devnull, "w", encoding="utf-8")
    elif not sys.stdout.isatty():
        try:
            sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        except Exception:  # noqa: BLE001
            pass
    if "--check" in argv:
        return run_check()
    if "--smoke" in argv:
        i = argv.index("--smoke")
        secs = float(argv[i + 1]) if i + 1 < len(argv) and argv[i + 1].replace(".", "").isdigit() else 3
        rc = run_gui(smoke_secs=secs)
        print("PASS 창이 떴다가 닫힘")
        return rc
    if "--screenshot" in argv:
        i = argv.index("--screenshot")
        return run_gui(screenshot=argv[i + 1], wait_status="--wait-status" in argv)
    return run_gui()


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
