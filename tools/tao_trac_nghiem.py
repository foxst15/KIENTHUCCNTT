#!/usr/bin/env python3
"""Sinh câu hỏi trắc nghiệm từ nội dung bài giảng (data/*.xml) -> data/tracnghiem.json

Cách làm: tìm các câu định nghĩa dạng "<Khái niệm> là <mô tả>" trong bài giảng, lọc kỹ, rồi tạo
  - câu "Theo bài giảng, X là gì?"            (4 đáp án là 4 mô tả)
  - câu "Khái niệm nào được mô tả là: ...?"   (4 đáp án là 4 khái niệm)
Đáp án nhiễu lấy từ các khái niệm khác của cùng môn. Mỗi câu kèm đoạn trích gốc để đối chiếu.
Chạy lại:  python tools/tao_trac_nghiem.py   (trong thư mục KIENTHUCCNTT)        """
import re, json, glob, os, random, sys
import xml.etree.ElementTree as ET
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); DATA = os.path.join(ROOT, 'data')
PER_SUBJECT, PER_CHAPTER = 80, 14
ACCEPT = json.load(open(os.path.join(HERE, 'duoc_chon.json'), encoding='utf-8')) if os.path.exists(os.path.join(HERE, 'duoc_chon.json')) else None

BUL = re.compile(r'^\s*([❑▪•●■◦○▫➢➤►\-–+*]|\d+[.)]|[a-zA-Z][.)])\s+')
HEADLINE = re.compile(r'^\s*(Chương|CHƯƠNG|Bài giảng|\d+\.\d+)')
def paragraphs(text):
    out, cur = [], []
    for l in text.split('\n'):
        s = l.strip()
        if not s or BUL.match(l) or HEADLINE.match(l):
            if cur: out.append(' '.join(cur)); cur = []
            if s and not HEADLINE.match(l): cur = [BUL.sub('', l).strip()]
        else: cur.append(s)
    if cur: out.append(' '.join(cur))
    return [re.sub(r'\s+', ' ', p).strip() for p in out]

RX = re.compile(r'^(?P<x>[^.:;()?!,=${}\[\]“”"\n]{3,48}?)\s+(?:là|được gọi là|gọi là)\s+(?P<y>[^?]{25,}?)[.;]?$')
BAD_X_START = r'(Như|Vì|Do|Để|Khi|Nếu|Kết quả|Tác dụng|Điều|Đây|Đó|Nó|Ví dụ|Chẳng hạn|Thông thường|Giả sử|Hai|Ba|Bốn|Năm|Một|Các|Những|Mỗi|Sau|Trước|Tại|Theo|Cho|Với|Bước|Xem|Tạo|Lưu ý|Ghi chú|Thật|Bài|Câu|Khả năng thứ|Vậy|Tuy|Nhưng|Còn|Mà|Và|Hoặc|Đặc biệt|Cụ thể|Chú ý|Nghĩa|Tức|Có|Không|Hãy|Phần|Trong|Ngoài|Bởi|Vì vậy|Do đó|Nhờ|Từ|Đối với|Dưới|Trên|Cũng|Lúc|Tiếp|Thứ|Mục|Chương|Slide|Hình|Bảng|Kỹ thuật này|Phương pháp này|Hệ thống này)\b'
BAD_X_ANY = re.compile(r'\b(đóng vai trò|có thể|được xem|xem|vẫn còn|thực chất|cũng|sẽ|đã|đang|thường|chỉ|luôn|còn|này|kia|đó|ấy|mấy|nhiều|cần|phải|nên|hãy|bị|được|giúp|cho phép|dùng để|khác nhau|giống|bằng|nhưng|tuy|vậy|nếu|khi|thì|rằng)\b', re.I)
BAD_Y_ANY = re.compile(r'(hình|sơ đồ|bảng sau|sau đây|dưới đây|ở trên|trên đây|như sau|ví dụ|slide|trang \d|bên dưới|bước \d|\[\d+\]|•|▪|❑|\bS ?=|\{|\}|\$|\\|=>|->)', re.I)
BAD_Y_START = re.compile(r'^(vậy|gì|như|cái|việc này|mấy|bao|rằng|để|nên|thì|và|hoặc|nhưng|còn|cũng|chỉ|không|chưa|đã|sẽ|đang)\b', re.I)
def clean(s): return re.sub(r'\[\d+\]', '', s).replace('  ', ' ').strip(' ;,:')
def words(s): return re.findall(r'\w+', s.lower())
def jacc(a, b):
    A, B = set(words(a)), set(words(b)); return len(A & B) / max(1, len(A | B))

def candidates(text):
    found = []
    for p in paragraphs(text):
        for s in re.split(r'(?<=[.;])\s+(?=[A-ZÀ-Ỹ])', p):
            s = s.strip(); m = RX.match(s)
            if not m: continue
            x, y = clean(BUL.sub('', m['x'])), clean(m['y'])
            nw = len(x.split())
            if not (1 <= nw <= 5) or not x[0].isupper() or re.match(BAD_X_START, x) or BAD_X_ANY.search(x): continue
            if re.search(r'\d', x) and nw > 2: continue
            if not (25 <= len(y) <= 160) or BAD_Y_ANY.search(y) or BAD_Y_START.match(y) or BAD_Y_ANY.search(x): continue
            if y.count('(') != y.count(')') or y.endswith(('và', 'hoặc', 'của', 'là', 'các')): continue
            if sum(c.isdigit() for c in y) > 8 or len(y.split()) < 6: continue
            found.append((x, y, s[:320]))
    return found

def build(mon_id, root):
    ten = root.get('ten'); lessons = [(int(b.get('stt')), b.get('tieude'), b.text or '') for b in root.findall('baihoc')]
    alltext = '\n'.join(t for _, _, t in lessons).lower(); cand, seen = [], set()
    for stt, tieude, text in lessons:
        for x, y, src in candidates(text):
            k = x.lower()
            if k in seen: continue
            if ACCEPT is not None and x not in ACCEPT.get(mon_id, []): continue     # chỉ lấy khái niệm đã duyệt tay
            seen.add(k)
            freq = alltext.count(k)
            score = min(freq, 8) + (3 if len(x.split()) <= 2 else 0) + (2 if 45 <= len(y) <= 120 else 0) + (2 if re.search(r'[A-Za-z]{3}', x) else 0)
            cand.append(dict(stt=stt, x=x, y=y, src=src, score=score))
    # chọn đều theo chương, ưu tiên khái niệm quan trọng
    by = {}
    for c in cand: by.setdefault(c['stt'], []).append(c)
    for v in by.values(): v.sort(key=lambda c: -c['score'])
    chosen = []
    for rnd in range(PER_CHAPTER):
        for stt in sorted(by):
            if rnd < len(by[stt]) and len(chosen) < PER_SUBJECT: chosen.append(by[stt][rnd])
    pool = cand  # nhiễu lấy từ toàn bộ khái niệm của môn
    out = []
    for i, c in enumerate(chosen):
        rnd = random.Random(f'{mon_id}{c["x"]}')
        reverse = (i % 2 == 1)
        if reverse:
            others = [p for p in pool if p['x'].lower() != c['x'].lower() and p['x'].lower() not in c['y'].lower() and c['x'].lower() not in p['x'].lower() and jacc(p['x'], c['x']) < 0.5]
            others.sort(key=lambda p: abs(len(p['x'].split()) - len(c['x'].split())) + rnd.random())
            dis = [p['x'] for p in others[:12]]; rnd.shuffle(dis); dis = dis[:3]
            if len(dis) < 3: continue
            q = f'Khái niệm nào được bài giảng mô tả là: “{c["y"][0].upper() + c["y"][1:]}”?'; opts = [c['x']] + dis
        else:
            others = [p for p in pool if p['x'].lower() != c['x'].lower() and jacc(p['y'], c['y']) < 0.3 and 0.55 < len(p['y']) / len(c['y']) < 1.8]
            others.sort(key=lambda p: (abs(len(p['y']) - len(c['y'])) / 40) + rnd.random() * 1.5)
            dis = []
            for p in others:
                if all(jacc(p['y'], d) < 0.3 for d in dis): dis.append(p['y'])
                if len(dis) == 3: break
            if len(dis) < 3: continue
            q = f'Theo bài giảng, “{c["x"]}” là gì?'; opts = [c['y'][0].upper() + c['y'][1:]] + [d[0].upper() + d[1:] for d in dis]
        out.append(dict(stt=c['stt'], q=q, o=opts, a=0, kw=c['x'], src=c['src']))   # a = vị trí đáp án đúng (khi chạy sẽ xáo trộn)
    return out

def norm(t): return re.sub(r'\s+', ' ', t.lower())
def excerpt(text, kw):
    """Đoạn bài giảng chứa từ khóa (ưu tiên đoạn dài, có nội dung giải thích)."""
    k = norm(kw); best = None
    for p in paragraphs(text):
        if k in norm(p):
            if len(p) >= 40 and (best is None or (len(best) < 60 or (60 <= len(p) <= 320 and len(p) > len(best)))): best = p
            elif best is None: best = p
    if not best: return None
    i = norm(best).find(k); a = max(0, i - 120); end = a + 320
    if a:                                    # không cắt giữa từ
        sp = best.find(' ', a); a = sp + 1 if 0 <= sp < i else a
    if end < len(best):
        sp = best.rfind(' ', i, end); end = sp if sp > i else end
    return ('…' if a else '') + best[a:end].strip() + ('…' if end < len(best) else '')

def authored(roots):
    sys.path.insert(0, HERE); from cau_viet_tay import Q
    out, miss = {}, []
    for mon, stt, kw, q, ok, bad in Q:
        r = roots.get(mon)
        if r is None: miss.append((mon, stt, kw, 'không có môn')); continue
        text = next((b.text or '' for b in r.findall('baihoc') if int(b.get('stt')) == stt), '')
        ex = excerpt(text, kw)
        if not ex: miss.append((mon, stt, kw, q)); continue
        out.setdefault(mon, []).append(dict(stt=stt, q=q, o=[ok] + bad, a=0, kw=kw, src=ex))
    return out, miss

def main():
    bank, total, roots = {}, 0, {}
    for f in sorted(glob.glob(os.path.join(DATA, '*.xml'))):
        if f.endswith('monhoc.xml'): continue
        r = ET.parse(f).getroot(); roots[r.get('id')] = r
    extra, miss = authored(roots)
    for mid, r in roots.items():
        items = build(mid, r) + extra.get(mid, [])
        titles = {int(b.get('stt')): b.get('tieude') for b in r.findall('baihoc')}
        for it in items: it['ct'] = titles.get(it['stt'], f'Chương {it["stt"]}')      # tên chương để báo cáo kết quả
        if items: bank[mid] = items; total += len(items)
        print(f'{mid:10s} {len(items):3d} câu  (viết tay {len(extra.get(mid, []))})', file=sys.stderr)
    for m in miss: print('  ! KHÔNG TÌM THẤY từ khóa trong bài giảng, bỏ câu:', m, file=sys.stderr)
    with open(os.path.join(DATA, 'tracnghiem.json'), 'w', encoding='utf-8') as fh: json.dump(bank, fh, ensure_ascii=False, separators=(',', ':'))
    print('Tổng', total, 'câu ->', os.path.join(DATA, 'tracnghiem.json'), file=sys.stderr)
if __name__=='__main__': main()
