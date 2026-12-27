import io
import os
import gc
import json
import tempfile
import traceback
import fitz  # PyMuPDF
import cv2
import numpy as np
from PIL import Image
from dotenv import load_dotenv
from flask import Flask, request, send_file, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename
import google.generativeai as genai

load_dotenv()

BASE_DIR = os.path.abspath(os.path.dirname(__file__))
DIST_DIR = os.path.join(BASE_DIR, 'frontend', 'dist')

app = Flask(__name__, static_folder=DIST_DIR, static_url_path='/')

CORS(app, resources={r"/*": {"origins": "*"}})

@app.after_request
def add_cors_headers(response):
    response.headers['Access-Control-Allow-Origin'] = '*'
    response.headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization'
    return response

ENVIRONMENT = os.getenv("ENVIRONMENT", "development")
PORT = int(os.getenv("PORT", 5000))

genai.configure(api_key=os.environ.get("GEMINI_API_KEY"))
generation_config = {
    "temperature": 0.2,
    "response_mime_type": "application/json",
}
model = genai.GenerativeModel("gemini-1.5-flash", generation_config=generation_config)

# Standard paper dimensions in PDF points (portrait: width, height; 72 pt = 1 inch)
PAPER_SIZES = {
    'a4': (595.28, 841.89),
    'letter': (612.0, 792.0),
    'legal': (612.0, 1008.0),
    'a5': (419.53, 595.28),
    'b5': (498.90, 708.66),
    'a3': (841.89, 1190.55),
    '4x6': (288.0, 432.0),
}

PORTRAIT_GRID_MAP = {
    1: (1, 1), 2: (2, 1), 3: (3, 1), 4: (2, 2),
    6: (3, 2), 8: (4, 2), 9: (3, 3), 12: (4, 3), 16: (4, 4)
}


def get_paper_dimensions(paper_size='a4', orientation='portrait'):
    key = (paper_size or 'a4').strip().lower()
    w, h = PAPER_SIZES.get(key, PAPER_SIZES['a4'])
    if orientation == 'landscape':
        return h, w
    return w, h


def cleanup_temp_file(path):
    if path and os.path.exists(path):
        try:
            os.remove(path)
        except OSError:
            pass


def send_and_cleanup_pdf(temp_path, download_name):
    response = send_file(
        temp_path,
        as_attachment=True,
        download_name=download_name,
        mimetype='application/pdf'
    )

    @response.call_on_close
    def remove_file():
        cleanup_temp_file(temp_path)

    return response


def hex_to_rgb(hex_color):
    try:
        h = (hex_color or '#000000').strip().lstrip('#')
        if len(h) == 6:
            return tuple(int(h[i:i+2], 16) / 255.0 for i in (0, 2, 4))
    except ValueError:
        pass
    return (0.0, 0.0, 0.0)


def stamp_watermark(page, custom_watermark, fontsize=7.5, x_margin=12):
    if custom_watermark and custom_watermark.strip():
        # Subtle faded slate-gray: clearly legible for branding, unobtrusive in B&W and color prints
        page.insert_text(
            (max(12.0, float(x_margin)), page.rect.height - 2.5),
            custom_watermark.strip(),
            fontsize=fontsize,
            color=(0.52, 0.55, 0.60)
        )


def parse_json_dict(raw_str):
    if not raw_str or not raw_str.strip():
        return {}
    try:
        parsed = json.loads(raw_str)
        return parsed if isinstance(parsed, dict) else {}
    except (ValueError, TypeError):
        return {}


def normalize_rotation(deg):
    try:
        val = int(deg) % 360
        return val if val in (0, 90, 180, 270) else 0
    except (ValueError, TypeError):
        return 0


def map_visual_box_to_source(nx0, ny0, nx1, ny1, rot):
    # Maps normalized (0..1) visual coordinates back to unrotated source page coordinates
    r = normalize_rotation(rot)
    if r == 90:
        return ny0, 1.0 - nx1, ny1, 1.0 - nx0
    if r == 180:
        return 1.0 - nx1, 1.0 - ny1, 1.0 - nx0, 1.0 - ny0
    if r == 270:
        return 1.0 - ny1, nx0, 1.0 - ny0, nx1
    return nx0, ny0, nx1, ny1


def safe_text_width(text, fontsize, fontname='helv'):
    try:
        return float(fitz.get_text_length(text, fontname=fontname, fontsize=fontsize))
    except Exception:
        return len(text) * fontsize * 0.54


def choose_auto_page_num_pos(page_w, page_h, bounds, style, gutter_type='none', is_odd_page=True):
    # bounds = (min_x0, min_y0, max_x1, max_y1)
    if not bounds:
        return 'right_side' if style == 'side_tab' else 'bottom_right'

    min_x0, min_y0, max_x1, max_y1 = bounds
    has_left_gutter = (gutter_type == 'left') or (gutter_type == 'alternating' and is_odd_page)
    top_space = max(0.0, min_y0)
    bottom_space = max(0.0, page_h - max_y1)
    left_space = max(0.0, min_x0 - (36.0 if has_left_gutter else 0.0))
    right_space = max(0.0, page_w - max_x1)

    if style == 'side_tab':
        if left_space > right_space + 12.0 and not has_left_gutter:
            return 'left_side'
        return 'right_side'

    if bottom_space >= 16.0:
        return 'bottom_right'
    if top_space >= 16.0:
        return 'top_right'
    if right_space >= 16.0:
        return 'right_side'
    if left_space >= 16.0 and not has_left_gutter:
        return 'left_side'
    return 'bottom_right'


def draw_rounded_rect_compat(page, rect, color, fill, width=0.65, radius=0.45):
    try:
        page.draw_rect(rect, color=color, fill=fill, width=width, radius=radius)
    except TypeError:
        page.draw_rect(rect, color=color, fill=fill, width=width)


def stamp_page_number(
    page, page_idx, total_pages, style='none', pos='auto', start_num=1,
    bounds=None, gutter_type='none', page_margin=10
):
    style = (style or 'none').strip().lower()
    if style == 'none' or not style:
        return

    num = max(1, int(start_num)) + page_idx
    total = max(1, int(start_num)) + total_pages - 1
    page_w, page_h = page.rect.width, page.rect.height
    is_odd_page = (page_idx % 2 == 0)

    resolved_pos = (pos or 'auto').strip().lower()
    if resolved_pos == 'auto':
        resolved_pos = choose_auto_page_num_pos(
            page_w, page_h, bounds, style, gutter_type=gutter_type, is_odd_page=is_odd_page
        )

    is_side = resolved_pos in ('right_side', 'left_side')
    ink = (0.18, 0.22, 0.30)
    muted = (0.42, 0.47, 0.56)
    border_col = (0.62, 0.67, 0.75)
    pill_fill = (0.97, 0.98, 0.99)

    if style == 'minimal':
        label = str(num)
    elif style == 'fraction':
        label = f"{num} / {total}"
    elif style == 'editorial':
        label = f"{num}"
    elif style == 'pill':
        label = f"{num:02d}"
    elif style == 'circle':
        label = str(num)
    elif style == 'side_tab':
        label = f"PAGE {num:02d} / {total:02d}"
    else:
        label = str(num)

    fs = 7.5 if style == 'side_tab' else 8.5
    fontname = 'hebo' if style in ('pill', 'circle', 'side_tab') else 'helv'
    tw = safe_text_width(label, fs, fontname=fontname)

    if is_side:
        # Dedicated vertical / sideways rendering (reads cleanly upward along outer margin)
        edge_x = (page_w - max(10.0, min(16.0, page_margin * 0.8 + 4.0))) if resolved_pos == 'right_side' else max(12.0, min(18.0, page_margin * 0.8 + 6.0))
        cy = page_h / 2.0

        if style == 'side_tab':
            bar_x = edge_x - 6.5 if resolved_pos == 'right_side' else edge_x + 4.5
            half_len = max(24.0, tw / 2.0 + 6.0)
            page.draw_line((bar_x, cy - half_len), (bar_x, cy + half_len), color=ink, width=1.1)
            text_x = edge_x + 2.0 if resolved_pos == 'right_side' else edge_x - 2.0
            page.insert_text((text_x, cy + tw / 2.0), label, fontsize=fs, fontname=fontname, color=ink, rotate=90)
        elif style == 'pill':
            pad_x, pad_y = 4.5, 7.0
            box = fitz.Rect(edge_x - fs * 0.6 - pad_x, cy - tw / 2.0 - pad_y, edge_x + fs * 0.4 + pad_x, cy + tw / 2.0 + pad_y)
            draw_rounded_rect_compat(page, box, color=border_col, fill=pill_fill, width=0.65, radius=0.45)
            page.insert_text((edge_x + fs * 0.25, cy + tw / 2.0), label, fontsize=fs, fontname=fontname, color=ink, rotate=90)
        elif style == 'circle':
            r = max(8.5, tw / 2.0 + 4.0)
            page.draw_circle((edge_x, cy), r, color=ink, fill=pill_fill, width=0.75)
            page.insert_text((edge_x + fs * 0.32, cy + tw / 2.0), label, fontsize=fs, fontname=fontname, color=ink, rotate=90)
        elif style == 'editorial':
            gap = tw / 2.0 + 5.0
            page.draw_line((edge_x, cy - gap - 12.0), (edge_x, cy - gap), color=muted, width=0.6)
            page.draw_line((edge_x, cy + gap), (edge_x, cy + gap + 12.0), color=muted, width=0.6)
            page.insert_text((edge_x + fs * 0.3, cy + tw / 2.0), label, fontsize=fs, fontname=fontname, color=ink, rotate=90)
        else:
            page.insert_text((edge_x + fs * 0.3, cy + tw / 2.0), label, fontsize=fs, fontname=fontname, color=ink, rotate=90)
        return

    # Horizontal top / bottom placement
    is_top = resolved_pos.startswith('top_')
    edge_pad_x = max(16.0, float(page_margin) + 4.0)
    if resolved_pos.endswith('_center'):
        cx = page_w / 2.0
    elif resolved_pos.endswith('_left'):
        cx = edge_pad_x + tw / 2.0 + 8.0
    else:
        cx = page_w - edge_pad_x - tw / 2.0 - 8.0

    if is_top:
        cy = max(11.0, min(18.0, (bounds[1] / 2.0) if bounds and bounds[1] > 14.0 else 12.0))
    else:
        bottom_free = (page_h - bounds[3]) if bounds else 16.0
        cy = page_h - max(10.0, min(18.0, bottom_free / 2.0 if bottom_free > 14.0 else 11.0))

    baseline_y = cy + fs * 0.35

    if style == 'pill':
        pad_x, pad_y = 6.5, 3.2
        box = fitz.Rect(cx - tw / 2.0 - pad_x, cy - fs * 0.55 - pad_y, cx + tw / 2.0 + pad_x, cy + fs * 0.55 + pad_y)
        draw_rounded_rect_compat(page, box, color=border_col, fill=pill_fill, width=0.65, radius=0.45)
        page.insert_text((cx - tw / 2.0, baseline_y), label, fontsize=fs, fontname=fontname, color=ink)
    elif style == 'circle':
        r = max(8.0, tw / 2.0 + 3.5)
        page.draw_circle((cx, cy), r, color=ink, fill=pill_fill, width=0.75)
        page.insert_text((cx - tw / 2.0, baseline_y), label, fontsize=fs, fontname=fontname, color=ink)
    elif style == 'editorial':
        gap = tw / 2.0 + 5.0
        page.draw_line((cx - gap - 14.0, cy), (cx - gap, cy), color=muted, width=0.6)
        page.draw_line((cx + gap, cy), (cx + gap + 14.0, cy), color=muted, width=0.6)
        page.insert_text((cx - tw / 2.0, baseline_y), label, fontsize=fs, fontname=fontname, color=ink)
    elif style == 'side_tab':
        # Horizontal clean tab when user forces top/bottom with side_tab style
        half_len = tw / 2.0 + 6.0
        page.draw_line((cx - half_len, cy - fs * 0.65), (cx + half_len, cy - fs * 0.65), color=ink, width=0.9)
        page.insert_text((cx - tw / 2.0, baseline_y), label, fontsize=fs, fontname=fontname, color=ink)
    else:
        page.insert_text((cx - tw / 2.0, baseline_y), label, fontsize=fs, fontname=fontname, color=ink)


def flush_protect_stamps(out_doc, doc, pending_protect_stamps, do_invert, whiten_bg, whiten_rects):
    if not pending_protect_stamps:
        return
    if do_invert and hasattr(out_doc, "bake"):
        out_doc.bake(annots=True, widgets=False)
    if whiten_bg and whiten_rects and hasattr(fitz, "PDF_BM_ColorDodge"):
        for page_idx, rect in whiten_rects:
            if 0 <= page_idx < len(out_doc):
                annot = out_doc[page_idx].add_rect_annot(rect)
                annot.set_border(width=0)
                annot.set_colors(stroke=[], fill=(0.24, 0.24, 0.24))
                annot.update(fill_color=(0.24, 0.24, 0.24), blend_mode=fitz.PDF_BM_ColorDodge)
        if hasattr(out_doc, "bake"):
            out_doc.bake(annots=True, widgets=False)
        whiten_rects.clear()

    for out_page_idx, render_rect, src_page_num, rot, regions in pending_protect_stamps:
        if not (0 <= out_page_idx < len(out_doc)) or not (0 <= src_page_num < len(doc)):
            continue
        out_page = out_doc[out_page_idx]
        src_rect = doc[src_page_num].rect
        for reg in regions:
            if not isinstance(reg, (list, tuple)) or len(reg) != 4:
                continue
            try:
                nx0, ny0, nx1, ny1 = [max(0.0, min(1.0, float(v))) for v in reg]
            except (ValueError, TypeError):
                continue
            if nx1 - nx0 < 0.01 or ny1 - ny0 < 0.01:
                continue
            sx0, sy0, sx1, sy1 = map_visual_box_to_source(nx0, ny0, nx1, ny1, rot)
            src_clip = fitz.Rect(
                src_rect.x0 + sx0 * src_rect.width,
                src_rect.y0 + sy0 * src_rect.height,
                src_rect.x0 + sx1 * src_rect.width,
                src_rect.y0 + sy1 * src_rect.height
            )
            dst_sub = fitz.Rect(
                render_rect.x0 + nx0 * render_rect.width,
                render_rect.y0 + ny0 * render_rect.height,
                render_rect.x0 + nx1 * render_rect.width,
                render_rect.y0 + ny1 * render_rect.height
            )
            if src_clip.width > 1.0 and src_clip.height > 1.0 and dst_sub.width > 1.0 and dst_sub.height > 1.0:
                out_page.show_pdf_page(dst_sub, doc, src_page_num, rotate=rot, clip=src_clip)


def parse_page_indices(pages_str, total_pages):
    if not pages_str or not pages_str.strip():
        return list(range(total_pages))
    if pages_str.strip().lower() == 'none':
        return []
    indices = []
    for token in pages_str.split(','):
        token = token.strip()
        if token.isdigit():
            idx = int(token)
            if 0 <= idx < total_pages:
                indices.append(idx)
    return indices


def resolve_grid_dimensions(
    n_up, orientation, grid_layout, printable_w, printable_h, slide_gap, ref_w, ref_h
):
    base_rows, base_cols = PORTRAIT_GRID_MAP.get(n_up, (1, 1))
    if base_rows == base_cols:
        return base_rows, base_cols

    mode = (grid_layout or 'auto').strip().lower()
    if mode == 'vertical':
        return base_rows, base_cols
    if mode == 'horizontal':
        return base_cols, base_rows

    # Auto Smart-Fit: test both orientations and pick whichever gives larger slides
    safe_ref_w = ref_w if ref_w > 0 else 16.0
    safe_ref_h = ref_h if ref_h > 0 else 9.0

    def calc_scale(r, c):
        cw = max(10.0, (printable_w - (c - 1) * slide_gap) / c)
        ch = max(10.0, (printable_h - (r - 1) * slide_gap) / r)
        return min(cw / safe_ref_w, ch / safe_ref_h)

    scale_v = calc_scale(base_rows, base_cols)
    scale_h = calc_scale(base_cols, base_rows)

    if abs(scale_v - scale_h) < 1e-6:
        return (base_cols, base_rows) if orientation == 'landscape' else (base_rows, base_cols)
    return (base_rows, base_cols) if scale_v > scale_h else (base_cols, base_rows)


def get_grid_layout(
    n_up, orientation, paper_size='a4', page_margin=10, slide_gap=0,
    gutter_type='none', is_odd_page=True, ref_w=16.0, ref_h=9.0,
    grid_layout='auto'
):
    page_w, page_h = get_paper_dimensions(paper_size, orientation)

    avail_w = page_w
    h_offset = 0

    if gutter_type == 'left':
        avail_w, h_offset = page_w - 36, 36
    elif gutter_type == 'alternating':
        avail_w, h_offset = page_w - 36, 36 if is_odd_page else 0

    printable_w = max(20.0, avail_w - (2 * page_margin))
    printable_h = max(20.0, page_h - (2 * page_margin))

    rows, cols = resolve_grid_dimensions(
        n_up, orientation, grid_layout, printable_w, printable_h, slide_gap, ref_w, ref_h
    )

    max_cell_w = max(10.0, (printable_w - (cols - 1) * slide_gap) / cols)
    max_cell_h = max(10.0, (printable_h - (rows - 1) * slide_gap) / rows)

    # Pack slides tightly using true aspect ratio so horizontal & vertical gaps match slide_gap exactly
    safe_ref_w = ref_w if ref_w > 0 else 16.0
    safe_ref_h = ref_h if ref_h > 0 else 9.0
    scale = min(max_cell_w / safe_ref_w, max_cell_h / safe_ref_h)
    slot_w = safe_ref_w * scale
    slot_h = safe_ref_h * scale

    block_w = cols * slot_w + (cols - 1) * slide_gap
    block_h = rows * slot_h + (rows - 1) * slide_gap

    start_x = h_offset + page_margin + (printable_w - block_w) / 2.0
    start_y = page_margin + (printable_h - block_h) / 2.0

    rects = []
    for r in range(rows):
        for c in range(cols):
            x0 = start_x + c * (slot_w + slide_gap)
            y0 = start_y + r * (slot_h + slide_gap)
            rects.append(fitz.Rect(x0, y0, x0 + slot_w, y0 + slot_h))

    return rects, rows * cols, page_w, page_h


def apply_inversion(page, render_rect, do_invert):
    if do_invert:
        annot = page.add_rect_annot(render_rect)
        # Strip PyMuPDF's default 1pt red annotation border completely
        annot.set_border(width=0)
        annot.set_colors(stroke=[], fill=(1, 1, 1))
        annot.update(fill_color=(1, 1, 1), blend_mode=fitz.PDF_BM_Difference)


def finalize_pdf_pages(
    out_doc, do_invert, custom_watermark, n_up,
    outline_rects=None, show_outline=False, outline_rgb=(0.0, 0.0, 0.0),
    page_margin=10, whiten_bg=False, whiten_rects=None,
    page_num_style='none', page_num_pos='auto', page_num_start=1,
    gutter_type='none'
):
    # 1. Permanently bake vector Difference masks into page content so Android/WhatsApp/mobile viewers render them
    if do_invert and hasattr(out_doc, "bake"):
        out_doc.bake(annots=True, widgets=False)

    # 2. Optional Pure-White Background (Ink Saver): 100% vector PDF ColorDodge lift (0 extra RAM, instant)
    #    Turns tinted/gray/cream/post-invert navy slide backgrounds into pure #FFFFFF while keeping black ink crisp.
    target_whiten_rects = whiten_rects if whiten_rects is not None else outline_rects
    if whiten_bg and target_whiten_rects and hasattr(fitz, "PDF_BM_ColorDodge"):
        for page_idx, rect in target_whiten_rects:
            if 0 <= page_idx < len(out_doc):
                annot = out_doc[page_idx].add_rect_annot(rect)
                annot.set_border(width=0)
                annot.set_colors(stroke=[], fill=(0.24, 0.24, 0.24))
                annot.update(fill_color=(0.24, 0.24, 0.24), blend_mode=fitz.PDF_BM_ColorDodge)
        if hasattr(out_doc, "bake"):
            out_doc.bake(annots=True, widgets=False)

    # 3. Strict Painter's Algorithm: draw slide outlines AFTER baking & protected region stamps
    if show_outline and outline_rgb is not None and outline_rects:
        for page_idx, rect in outline_rects:
            if 0 <= page_idx < len(out_doc):
                out_doc[page_idx].draw_rect(rect, color=outline_rgb, width=0.75)

    # Compute occupied slide bounds per output sheet for Auto-Space Page Numbers
    sheet_bounds = {}
    if outline_rects:
        for page_idx, rect in outline_rects:
            if page_idx not in sheet_bounds:
                sheet_bounds[page_idx] = [rect.x0, rect.y0, rect.x1, rect.y1]
            else:
                b = sheet_bounds[page_idx]
                b[0] = min(b[0], rect.x0)
                b[1] = min(b[1], rect.y0)
                b[2] = max(b[2], rect.x1)
                b[3] = max(b[3], rect.y1)

    # 4. Stamp compact watermark + Designed Auto-Space Page Numbers LAST
    wm_fontsize = 8.0 if n_up == 1 else 7.5
    total_sheets = len(out_doc)
    for out_idx, out_page in enumerate(out_doc):
        stamp_watermark(out_page, custom_watermark, fontsize=wm_fontsize, x_margin=max(12.0, page_margin))
        if page_num_style and page_num_style != 'none':
            stamp_page_number(
                out_page, out_idx, total_sheets,
                style=page_num_style, pos=page_num_pos, start_num=page_num_start,
                bounds=sheet_bounds.get(out_idx), gutter_type=gutter_type,
                page_margin=page_margin
            )


def process_pdf_pages(
    doc, page_indices, n_up, orientation, gutter_type, out_doc,
    paper_size='a4', do_invert=True, page_margin=10, slide_gap=0,
    show_outline=True, outline_rgb=(0.0, 0.0, 0.0), grid_layout='auto',
    current_rect_idx=0, new_page=None, active_grid_rects=None,
    outline_rects=None, whiten_rects=None, skip_invert_pages=None,
    page_rotations=None, protect_regions=None, pending_protect_stamps=None
):

    def create_new_page(ref_w, ref_h):
        is_odd_sheet = (len(out_doc) % 2 == 0)
        grid_rects, max_per_page, target_w, target_h = get_grid_layout(
            n_up, orientation, paper_size=paper_size, page_margin=page_margin,
            slide_gap=slide_gap, gutter_type=gutter_type, is_odd_page=is_odd_sheet,
            ref_w=ref_w, ref_h=ref_h, grid_layout=grid_layout
        )
        new_p = out_doc.new_page(width=target_w, height=target_h)
        return new_p, grid_rects, max_per_page

    grid_rects = active_grid_rects
    max_per_page = len(grid_rects) if grid_rects else None

    for page_num in page_indices:
        if page_num >= len(doc):
            continue
        page = doc[page_num]

        rot = normalize_rotation(page_rotations.get(str(page_num), 0)) if page_rotations else 0
        if rot in (90, 270):
            slide_w = page.rect.height
            slide_h = page.rect.width
        else:
            slide_w = page.rect.width
            slide_h = page.rect.height

        if new_page is None or grid_rects is None:
            new_page, grid_rects, max_per_page = create_new_page(slide_w, slide_h)
            current_rect_idx = 0

        target_rect = grid_rects[current_rect_idx]

        scale = min(target_rect.width / slide_w, target_rect.height / slide_h)
        fit_w = slide_w * scale
        fit_h = slide_h * scale
        dx = (target_rect.width - fit_w) / 2.0
        dy = (target_rect.height - fit_h) / 2.0

        render_rect = fitz.Rect(
            target_rect.x0 + dx,
            target_rect.y0 + dy,
            target_rect.x0 + dx + fit_w,
            target_rect.y0 + dy + fit_h
        )

        new_page.show_pdf_page(render_rect, doc, page_num, rotate=rot)
        page_do_invert = do_invert and (skip_invert_pages is None or page_num not in skip_invert_pages)
        apply_inversion(new_page, render_rect, page_do_invert)
        if outline_rects is not None:
            outline_rects.append((new_page.number, render_rect))
        if whiten_rects is not None and page_do_invert:
            whiten_rects.append((new_page.number, render_rect))
        if pending_protect_stamps is not None and page_do_invert and protect_regions:
            regs = protect_regions.get(str(page_num))
            if isinstance(regs, list) and len(regs) > 0:
                pending_protect_stamps.append((new_page.number, render_rect, page_num, rot, regs))

        current_rect_idx += 1
        if current_rect_idx >= max_per_page:
            current_rect_idx = 0
            new_page = None
            grid_rects = None

    return current_rect_idx, new_page, grid_rects


@app.route('/api/v1/process-pdf', methods=['POST'])
def process_pdf_endpoint():
    if 'file' not in request.files:
        return jsonify({"error": "No file part provided"}), 400
    file = request.files['file']
    if file.filename == '':
        return jsonify({"error": "No selected file"}), 400

    safe_filename = secure_filename(file.filename)
    if not safe_filename:
        safe_filename = "Document.pdf"

    custom_watermark = request.form.get('watermark', 'Optimized by PrepPrint.in')
    pages_to_keep_str = request.form.get('pages_to_keep', '')
    n_up = int(request.form.get('n_up', 1))
    orientation = request.form.get('orientation', 'portrait')
    paper_size = request.form.get('paper_size', 'a4')
    grid_layout = request.form.get('grid_layout', 'auto')
    gutter_type = request.form.get('gutter_margin', 'none')
    skip_invert = request.form.get('skip_invert', 'false') == 'true'
    do_invert = (request.form.get('invert_colors', 'true') == 'true') and not skip_invert
    whiten_bg = (request.form.get('whiten_bg', 'false') == 'true') and not skip_invert
    page_margin = max(0.0, min(40.0, float(request.form.get('page_margin', 10))))
    slide_gap = max(0.0, min(30.0, float(request.form.get('slide_gap', 0))))
    show_outline = request.form.get('show_outline', 'true') == 'true'
    outline_rgb = hex_to_rgb(request.form.get('outline_color', '#000000'))
    page_num_style = request.form.get('page_num_style', 'none')
    page_num_pos = request.form.get('page_num_pos', 'auto')
    try:
        page_num_start = min(99999, max(1, int(request.form.get('page_num_start', 1))))
    except ValueError:
        page_num_start = 1
    page_rotations = parse_json_dict(request.form.get('page_rotations', ''))
    protect_regions = parse_json_dict(request.form.get('protect_regions', ''))

    temp_path = None
    doc = None
    out_doc = None
    try:
        raw_bytes = file.read()
        if not raw_bytes:
            return jsonify({"error": "Uploaded PDF file is empty."}), 400
        doc = fitz.open(stream=raw_bytes, filetype="pdf")
        if getattr(doc, "needs_pass", False):
            return jsonify({"error": "This PDF is password-protected. Please unlock it first before uploading."}), 400
        page_indices = parse_page_indices(pages_to_keep_str, len(doc))
        if not page_indices:
            return jsonify({"error": "No valid pages selected to process."}), 400

        skip_pages_raw = request.form.get('skip_invert_pages', '')
        skip_pages_set = {
            int(tok.strip()) for tok in skip_pages_raw.split(',')
            if tok.strip().isdigit()
        }

        out_doc = fitz.open()
        outline_rects = []
        whiten_rects = []
        pending_protect_stamps = []
        process_pdf_pages(
            doc, page_indices, n_up, orientation, gutter_type, out_doc,
            paper_size=paper_size, do_invert=do_invert, page_margin=page_margin,
            slide_gap=slide_gap, show_outline=show_outline, outline_rgb=outline_rgb,
            grid_layout=grid_layout, outline_rects=outline_rects,
            whiten_rects=whiten_rects, skip_invert_pages=skip_pages_set,
            page_rotations=page_rotations, protect_regions=protect_regions,
            pending_protect_stamps=pending_protect_stamps
        )

        flush_protect_stamps(out_doc, doc, pending_protect_stamps, do_invert, whiten_bg, whiten_rects)

        finalize_pdf_pages(
            out_doc, do_invert, custom_watermark, n_up,
            outline_rects=outline_rects, show_outline=show_outline, outline_rgb=outline_rgb,
            page_margin=page_margin, whiten_bg=whiten_bg, whiten_rects=whiten_rects,
            page_num_style=page_num_style, page_num_pos=page_num_pos,
            page_num_start=page_num_start, gutter_type=gutter_type
        )

        temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
        temp_path = temp_file.name
        temp_file.close()

        out_doc.save(temp_path)
        out_doc.close()
        out_doc = None
        doc.close()
        doc = None

        gc.collect()
        return send_and_cleanup_pdf(temp_path, f"PrepPrint_{safe_filename}")
    except Exception as e:
        if out_doc is not None:
            out_doc.close()
        if doc is not None:
            doc.close()
        cleanup_temp_file(temp_path)
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/v1/merge-pdfs', methods=['POST'])
def merge_pdfs_endpoint():
    if 'files' not in request.files:
        return jsonify({"error": "No files provided"}), 400
    files = request.files.getlist('files')
    if not files or files[0].filename == '':
        return jsonify({"error": "No selected files"}), 400

    custom_watermark = request.form.get('watermark', 'Optimized by PrepPrint.in')
    page_maps = request.form.getlist('page_maps')
    n_up = int(request.form.get('n_up', 1))
    orientation = request.form.get('orientation', 'portrait')
    paper_size = request.form.get('paper_size', 'a4')
    grid_layout = request.form.get('grid_layout', 'auto')
    gutter_type = request.form.get('gutter_margin', 'none')
    do_invert = request.form.get('invert_colors', 'true') == 'true'
    whiten_bg = request.form.get('whiten_bg', 'false') == 'true'
    page_margin = max(0.0, min(40.0, float(request.form.get('page_margin', 10))))
    slide_gap = max(0.0, min(30.0, float(request.form.get('slide_gap', 0))))
    show_outline = request.form.get('show_outline', 'true') == 'true'
    outline_rgb = hex_to_rgb(request.form.get('outline_color', '#000000'))
    page_num_style = request.form.get('page_num_style', 'none')
    page_num_pos = request.form.get('page_num_pos', 'auto')
    try:
        page_num_start = min(99999, max(1, int(request.form.get('page_num_start', 1))))
    except ValueError:
        page_num_start = 1

    temp_path = None
    out_doc = None
    skip_invert_raw = request.form.get('skip_invert_indices', '')
    skip_invert_set = {
        int(tok.strip()) for tok in skip_invert_raw.split(',')
        if tok.strip().isdigit()
    }
    skip_invert_page_maps = request.form.getlist('skip_invert_page_maps')
    page_rotations_maps = request.form.getlist('page_rotations_maps')
    protect_regions_maps = request.form.getlist('protect_regions_maps')

    try:
        out_doc = fitz.open()
        outline_rects = []
        whiten_rects = []
        global_rect_idx, global_active_page, global_grid_rects = 0, None, None

        for index, file in enumerate(files):
            raw_bytes = file.read()
            if not raw_bytes:
                return jsonify({"error": f"File '{file.filename or 'PDF'}' is empty."}), 400
            doc = fitz.open(stream=raw_bytes, filetype="pdf")
            if getattr(doc, "needs_pass", False):
                doc.close()
                return jsonify({"error": f"File '{file.filename or 'PDF'}' is password-protected. Unlock it before merging."}), 400
            try:
                page_map_str = page_maps[index] if index < len(page_maps) else ''
                page_indices = parse_page_indices(page_map_str, len(doc))
                file_do_invert = do_invert and (index not in skip_invert_set)
                file_skip_pages_raw = skip_invert_page_maps[index] if index < len(skip_invert_page_maps) else ''
                file_skip_pages_set = {
                    int(tok.strip()) for tok in file_skip_pages_raw.split(',')
                    if tok.strip().isdigit()
                }
                file_rotations = parse_json_dict(page_rotations_maps[index]) if index < len(page_rotations_maps) else {}
                file_protect_regions = parse_json_dict(protect_regions_maps[index]) if index < len(protect_regions_maps) else {}
                file_pending_stamps = []
                if page_indices:
                    global_rect_idx, global_active_page, global_grid_rects = process_pdf_pages(
                        doc, page_indices, n_up, orientation, gutter_type, out_doc,
                        paper_size=paper_size, do_invert=file_do_invert, page_margin=page_margin,
                        slide_gap=slide_gap, show_outline=show_outline, outline_rgb=outline_rgb,
                        grid_layout=grid_layout, current_rect_idx=global_rect_idx,
                        new_page=global_active_page, active_grid_rects=global_grid_rects,
                        outline_rects=outline_rects, whiten_rects=whiten_rects,
                        skip_invert_pages=file_skip_pages_set,
                        page_rotations=file_rotations,
                        protect_regions=file_protect_regions,
                        pending_protect_stamps=file_pending_stamps
                    )
                    flush_protect_stamps(out_doc, doc, file_pending_stamps, file_do_invert, whiten_bg, whiten_rects)
            finally:
                doc.close()

            gc.collect()

        if len(out_doc) == 0:
            out_doc.close()
            out_doc = None
            return jsonify({"error": "No valid pages selected to merge."}), 400

        finalize_pdf_pages(
            out_doc, do_invert, custom_watermark, n_up,
            outline_rects=outline_rects, show_outline=show_outline, outline_rgb=outline_rgb,
            page_margin=page_margin, whiten_bg=whiten_bg, whiten_rects=whiten_rects,
            page_num_style=page_num_style, page_num_pos=page_num_pos,
            page_num_start=page_num_start, gutter_type=gutter_type
        )

        temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
        temp_path = temp_file.name
        temp_file.close()

        out_doc.save(temp_path)
        out_doc.close()
        out_doc = None

        gc.collect()
        return send_and_cleanup_pdf(temp_path, "PrepPrint_Merged.pdf")
    except Exception as e:
        if out_doc is not None:
            out_doc.close()
        cleanup_temp_file(temp_path)
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/v1/reduce-size', methods=['POST'])
def reduce_size_endpoint():
    temp_path = None
    doc = None
    try:
        if 'file' not in request.files:
            return jsonify({"error": "No file part provided"}), 400
        file = request.files['file']

        safe_filename = secure_filename(file.filename)
        if not safe_filename:
            safe_filename = "reduced_image.jpg"

        target_kb = float(request.form.get('target_kb', '150'))
        target_bytes = target_kb * 1024
        ext = safe_filename.rsplit('.', 1)[-1].lower() if '.' in safe_filename else ''

        if ext == 'pdf':
            doc = fitz.open(stream=file.read(), filetype="pdf")
            temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
            temp_path = temp_file.name
            temp_file.close()

            doc.save(temp_path)
            doc.close()
            doc = None
            gc.collect()
            return send_and_cleanup_pdf(temp_path, f"reduced_{safe_filename}")

        elif ext in ['jpg', 'jpeg', 'png']:
            output_stream = io.BytesIO()
            img = Image.open(file.stream)
            if img.mode in ("RGBA", "P"):
                img = img.convert("RGB")
            quality = 95
            img.save(output_stream, format="JPEG", quality=quality)

            while output_stream.tell() > target_bytes and quality > 10:
                quality -= 5
                output_stream.seek(0)
                output_stream.truncate()
                img.save(output_stream, format="JPEG", quality=quality)

            if output_stream.tell() > target_bytes:
                scale = 0.9
                while output_stream.tell() > target_bytes and scale > 0.3:
                    new_width = max(1, int(img.width * scale))
                    new_height = max(1, int(img.height * scale))
                    resized_img = img.resize((new_width, new_height), Image.Resampling.LANCZOS)
                    output_stream.seek(0)
                    output_stream.truncate()
                    resized_img.save(output_stream, format="JPEG", quality=quality)
                    scale -= 0.1

            output_stream.seek(0)
            return send_file(
                output_stream,
                as_attachment=True,
                download_name=f"reduced_{safe_filename.rsplit('.', 1)[0]}.jpg",
                mimetype='image/jpeg'
            )
        else:
            return jsonify({"error": f"Unsupported file type: {ext}"}), 400

    except Exception as e:
        if doc is not None:
            doc.close()
        cleanup_temp_file(temp_path)
        return jsonify({"error": f"Backend Error: {str(e)}"}), 500


@app.route('/api/v1/generate-study-materials', methods=['POST'])
def generate_study_materials():
    doc = None
    try:
        if 'file' not in request.files:
            return jsonify({"error": "No file provided"}), 400
        file = request.files['file']
        doc = fitz.open(stream=file.read(), filetype="pdf")
        extracted_text = "".join([doc[page_num].get_text() for page_num in range(min(len(doc), 30))])
        doc.close()
        doc = None
        gc.collect()

        prompt = f"""
        You are an expert academic tutor. Analyze the following textbook chapter/notes and generate study materials.
        You MUST respond with a valid JSON object matching this exact structure:
        {{ "summary": "A high-yield, 3-paragraph summary of the core concepts.",
           "flashcards": [ {{"question": "Specific question?", "answer": "Clear, concise answer."}} ] }}
        Here is the text to analyze: {extracted_text}
        """
        response = model.generate_content(prompt)
        return jsonify(json.loads(response.text))
    except Exception as e:
        if doc is not None:
            doc.close()
        return jsonify({"error": f"AI Processing Error: {str(e)}"}), 500


def order_points(pts):
    rect = np.zeros((4, 2), dtype="float32")
    s = pts.sum(axis=1)
    rect[0] = pts[np.argmin(s)]
    rect[2] = pts[np.argmax(s)]
    diff = np.diff(pts, axis=1)
    rect[1] = pts[np.argmin(diff)]
    rect[3] = pts[np.argmax(diff)]
    return rect


@app.route('/api/v1/scan/detect-corners', methods=['POST'])
def scan_detect_corners():
    try:
        if 'file' not in request.files:
            return jsonify({"error": "No file provided"}), 400
        file = request.files['file']

        file_bytes = np.frombuffer(file.read(), np.uint8)
        image = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
        if image is None:
            return jsonify({"error": "Invalid image"}), 400

        orig_h, orig_w = image.shape[:2]
        ratio = orig_h / 500.0
        resized = cv2.resize(image, (int(orig_w / ratio), 500))

        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY)
        gray = cv2.GaussianBlur(gray, (5, 5), 0)
        edged = cv2.Canny(gray, 75, 200)

        cnts, _ = cv2.findContours(edged.copy(), cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        cnts = sorted(cnts, key=cv2.contourArea, reverse=True)[:5]

        screenCnt = None
        for c in cnts:
            peri = cv2.arcLength(c, True)
            approx = cv2.approxPolyDP(c, 0.02 * peri, True)
            if len(approx) == 4:
                screenCnt = approx
                break

        if screenCnt is None:
            corners = [{"x": 10, "y": 10}, {"x": 90, "y": 10}, {"x": 90, "y": 90}, {"x": 10, "y": 90}]
        else:
            screenCnt = (screenCnt.reshape(4, 2) * ratio)
            corners = [
                {
                    "x": min(100, max(0, (pt[0] / orig_w) * 100)),
                    "y": min(100, max(0, (pt[1] / orig_h) * 100))
                }
                for pt in screenCnt
            ]

        return jsonify({"corners": corners})

    except Exception as e:
        return jsonify({"error": f"Corner detection failed: {str(e)}"}), 500


@app.route('/api/v1/scan/process', methods=['POST'])
def scan_process():
    try:
        if 'file' not in request.files:
            return jsonify({"error": "No file provided"}), 400
        file = request.files['file']
        corners_str = request.form.get('corners')
        filter_mode = request.form.get('filter_mode', 'color_enhanced')

        file_bytes = np.frombuffer(file.read(), np.uint8)
        image = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)

        if image is None:
            return jsonify({"error": "Backend could not decode image."}), 400

        MAX_DIMENSION = 1600
        h, w = image.shape[:2]
        if max(h, w) > MAX_DIMENSION:
            scale_factor = MAX_DIMENSION / float(max(h, w))
            image = cv2.resize(image, (int(w * scale_factor), int(h * scale_factor)), interpolation=cv2.INTER_AREA)

        orig_h, orig_w = image.shape[:2]

        if corners_str:
            pts_dict = json.loads(corners_str)
            pts = np.array([[(p['x'] / 100.0) * orig_w, (p['y'] / 100.0) * orig_h] for p in pts_dict], dtype="float32")
            rect = order_points(pts)
            (tl, tr, br, bl) = rect
            widthA = np.sqrt(((br[0] - bl[0]) ** 2) + ((br[1] - bl[1]) ** 2))
            widthB = np.sqrt(((tr[0] - tl[0]) ** 2) + ((tr[1] - tl[1]) ** 2))
            maxWidth = max(int(widthA), int(widthB))
            heightA = np.sqrt(((tr[0] - br[0]) ** 2) + ((tr[1] - br[1]) ** 2))
            heightB = np.sqrt(((tl[0] - bl[0]) ** 2) + ((tl[1] - bl[1]) ** 2))
            maxHeight = max(int(heightA), int(heightB))

            if maxWidth > 10 and maxHeight > 10:
                dst = np.array([[0, 0], [maxWidth - 1, 0], [maxWidth - 1, maxHeight - 1], [0, maxHeight - 1]], dtype="float32")
                M = cv2.getPerspectiveTransform(rect, dst)
                warped = cv2.warpPerspective(image, M, (maxWidth, maxHeight))
            else:
                warped = image.copy()
        else:
            warped = image.copy()

        if warped.shape[0] < 25 or warped.shape[1] < 25:
            final_img = warped
        else:
            if filter_mode == 'color_enhanced':
                lab = cv2.cvtColor(warped, cv2.COLOR_BGR2LAB)
                l, a, b = cv2.split(lab)
                dilated = cv2.dilate(l, np.ones((7, 7), np.uint8))
                bg = cv2.medianBlur(dilated, 21)
                diff = (255 - cv2.absdiff(l, bg)).astype(np.uint8)
                l_norm = cv2.normalize(diff, None, alpha=0, beta=255, norm_type=cv2.NORM_MINMAX, dtype=cv2.CV_8UC1)
                clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
                l_final = clahe.apply(l_norm)
                merged = cv2.merge((l_final, a, b))
                final_img = cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)

            elif filter_mode == 'bw':
                gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
                dilated = cv2.dilate(gray, np.ones((7, 7), np.uint8))
                bg = cv2.medianBlur(dilated, 21)
                diff = (255 - cv2.absdiff(gray, bg)).astype(np.uint8)
                final_img = cv2.adaptiveThreshold(diff, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 15, 10)

            elif filter_mode == 'print':
                gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
                dilated = cv2.dilate(gray, np.ones((7, 7), np.uint8))
                bg = cv2.medianBlur(dilated, 21)
                diff = (255 - cv2.absdiff(gray, bg)).astype(np.uint8)
                clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
                final_img = clahe.apply(diff)

            elif filter_mode == 'vibrant':
                hsv = cv2.cvtColor(warped, cv2.COLOR_BGR2HSV)
                h_ch, s_ch, v_ch = cv2.split(hsv)
                clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
                v_ch = clahe.apply(v_ch)
                s_ch = cv2.add(s_ch, 30)
                final_hsv = cv2.merge((h_ch, s_ch, v_ch))
                final_img = cv2.cvtColor(final_hsv, cv2.COLOR_HSV2BGR)

            elif filter_mode == 'high_contrast':
                gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
                final_img = cv2.convertScaleAbs(gray, alpha=1.5, beta=-30)

            elif filter_mode == 'ocr':
                gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
                gaussian = cv2.GaussianBlur(gray, (0, 0), 2.0)
                unsharp = cv2.addWeighted(gray, 1.5, gaussian, -0.5, 0)
                _, final_img = cv2.threshold(unsharp, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
            else:
                final_img = warped

        is_success, buffer = cv2.imencode(".jpg", final_img, [cv2.IMWRITE_JPEG_QUALITY, 95])
        if not is_success:
            return jsonify({"error": "Failed to encode processed image."}), 500

        io_buf = io.BytesIO(buffer.tobytes())
        io_buf.seek(0)
        return send_file(io_buf, mimetype='image/jpeg', as_attachment=True, download_name="Enhanced_Document.jpg")

    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/v1/scan/export-pdf', methods=['POST'])
def scan_export_pdf():
    temp_path = None
    doc = None
    try:
        files = request.files.getlist('files')
        if not files:
            return jsonify({"error": "No files provided"}), 400

        paper_size = request.form.get('paper_size', 'a4')
        page_w, page_h = get_paper_dimensions(paper_size, 'portrait')

        doc = fitz.open()

        for file in files:
            img_bytes = file.read()
            page = doc.new_page(width=page_w, height=page_h)
            with Image.open(io.BytesIO(img_bytes)) as img:
                img_w, img_h = img.width, img.height
            img_ratio = img_w / img_h
            page_ratio = page_w / page_h

            if img_ratio > page_ratio:
                new_w, new_h = page_w, page_w / img_ratio
            else:
                new_h, new_w = page_h, page_h * img_ratio

            x, y = (page_w - new_w) / 2, (page_h - new_h) / 2
            page.insert_image(fitz.Rect(x, y, x + new_w, y + new_h), stream=img_bytes)

        temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
        temp_path = temp_file.name
        temp_file.close()

        doc.save(temp_path)
        doc.close()
        doc = None
        gc.collect()

        return send_and_cleanup_pdf(temp_path, "PrepPrint_Enhanced_Scans.pdf")
    except Exception as e:
        if doc is not None:
            doc.close()
        cleanup_temp_file(temp_path)
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/v1/scan/generate-id-layout', methods=['POST'])
def scan_generate_id_layout():
    temp_path = None
    out_doc = None
    try:
        grid_format = request.form.get('grid_format', '1x2')
        paper_size = request.form.get('paper_size', 'a4')
        card_size_mode = request.form.get('card_size_mode', 'fit').strip().lower()
        cut_guides = request.form.get('cut_guides', 'solid').strip().lower()
        page_w, page_h = get_paper_dimensions(paper_size, 'portrait')

        try:
            parts = grid_format.lower().split('x')
            cols = max(1, min(6, int(parts[0])))
            rows = max(1, min(6, int(parts[1])))
        except (ValueError, IndexError):
            cols, rows = 1, 2

        total_slots = cols * rows
        margin = 20
        gap = 18 if card_size_mode == 'cr80' else 12
        avail_w = page_w - (2 * margin)
        avail_h = page_h - (2 * margin)

        if card_size_mode == 'cr80':
            # Exact ISO/IEC 7810 ID-1 (CR80: 85.6 x 54.0 mm) in PDF points
            base_w, base_h = 242.65, 153.07
            max_w = (avail_w - ((cols - 1) * gap)) / cols
            max_h = (avail_h - ((rows - 1) * gap)) / rows
            fit_scale = min(1.0, max_w / base_w, max_h / base_h)
            cell_w = base_w * fit_scale
            cell_h = base_h * fit_scale
            block_w = cols * cell_w + (cols - 1) * gap
            block_h = rows * cell_h + (rows - 1) * gap
            start_x = margin + (avail_w - block_w) / 2.0
            start_y = margin + min(40.0, (avail_h - block_h) / 2.0)
        else:
            cell_w = (avail_w - ((cols - 1) * gap)) / cols
            cell_h = (avail_h - ((rows - 1) * gap)) / rows
            start_x = margin
            start_y = margin

        out_doc = fitz.open()
        page = out_doc.new_page(width=page_w, height=page_h)

        placed_any = False
        for idx in range(total_slots):
            file_key = f'file_{idx}'
            if file_key not in request.files:
                continue

            uploaded = request.files[file_key]
            file_bytes = uploaded.read()
            if not file_bytes:
                continue

            placed_any = True
            r = idx // cols
            c = idx % cols
            x0 = start_x + c * (cell_w + gap)
            y0 = start_y + r * (cell_h + gap)
            cell_rect = fitz.Rect(x0, y0, x0 + cell_w, y0 + cell_h)

            safe_name = secure_filename(uploaded.filename or '').lower()
            is_pdf = (uploaded.mimetype == 'application/pdf') or safe_name.endswith('.pdf')

            if is_pdf:
                src_doc = fitz.open(stream=file_bytes, filetype="pdf")
                try:
                    if len(src_doc) > 0:
                        src_rect = src_doc[0].rect
                        scale = min(cell_rect.width / src_rect.width, cell_rect.height / src_rect.height)
                        fit_w = src_rect.width * scale
                        fit_h = src_rect.height * scale
                        dx = (cell_rect.width - fit_w) / 2
                        dy = (cell_rect.height - fit_h) / 2
                        fit_rect = fitz.Rect(
                            cell_rect.x0 + dx,
                            cell_rect.y0 + dy,
                            cell_rect.x0 + dx + fit_w,
                            cell_rect.y0 + dy + fit_h
                        )
                        page.show_pdf_page(fit_rect, src_doc, 0)
                finally:
                    src_doc.close()
            else:
                page.insert_image(cell_rect, stream=file_bytes, keep_proportion=True)

            if cut_guides == 'dashed':
                page.draw_rect(cell_rect, color=(0.55, 0.55, 0.55), width=0.6, dashes="[4 3]")
            elif cut_guides == 'solid':
                page.draw_rect(cell_rect, color=(0.75, 0.75, 0.75), width=0.5)

        if not placed_any:
            out_doc.close()
            out_doc = None
            return jsonify({"error": "No valid files provided for ID layout."}), 400

        temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
        temp_path = temp_file.name
        temp_file.close()

        out_doc.save(temp_path)
        out_doc.close()
        out_doc = None
        gc.collect()

        return send_and_cleanup_pdf(temp_path, f"PrepPrint_ID_Layout_{paper_size.upper()}.pdf")
    except Exception as e:
        if out_doc is not None:
            out_doc.close()
        cleanup_temp_file(temp_path)
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/v1/studio/passport-sheet', methods=['POST'])
def generate_passport_sheet():
    temp_path = None
    doc = None
    try:
        if 'file' not in request.files:
            return jsonify({"error": "No file provided"}), 400
        file = request.files['file']
        img_bytes = file.read()

        paper_size = request.form.get('paper_size', 'a4')
        paper_w, paper_h = get_paper_dimensions(paper_size, 'portrait')

        # Standard 35 x 45 mm passport photo in PDF points
        PHOTO_W, PHOTO_H = 99, 127
        min_gap = 12

        cols = max(1, int((paper_w - min_gap) // (PHOTO_W + min_gap)))
        rows = max(1, int((paper_h - min_gap) // (PHOTO_H + min_gap)))

        doc = fitz.open()
        page = doc.new_page(width=paper_w, height=paper_h)

        margin_x = (paper_w - (cols * PHOTO_W)) / (cols + 1)
        margin_y = (paper_h - (rows * PHOTO_H)) / (rows + 1)

        for row in range(rows):
            for col in range(cols):
                x0 = margin_x + col * (PHOTO_W + margin_x)
                y0 = margin_y + row * (PHOTO_H + margin_y)
                rect = fitz.Rect(x0, y0, x0 + PHOTO_W, y0 + PHOTO_H)
                page.insert_image(rect, stream=img_bytes)
                page.draw_rect(rect, color=(0.8, 0.8, 0.8), width=0.5)

        temp_file = tempfile.NamedTemporaryFile(delete=False, suffix=".pdf")
        temp_path = temp_file.name
        temp_file.close()

        doc.save(temp_path)
        doc.close()
        doc = None
        gc.collect()

        return send_and_cleanup_pdf(temp_path, f"Passport_Print_Sheet_{paper_size.upper()}.pdf")
    except Exception as e:
        if doc is not None:
            doc.close()
        cleanup_temp_file(temp_path)
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/assets/<path:path>')
def serve_assets(path):
    assets_dir = os.path.join(DIST_DIR, 'assets')
    return send_from_directory(assets_dir, path)


@app.route('/', defaults={'path': ''})
@app.route('/<path:path>')
def serve(path):
    if path.startswith('api/'):
        return jsonify({"error": "API route not found"}), 404

    target_file = os.path.join(DIST_DIR, path)
    if path != "" and os.path.exists(target_file):
        return send_from_directory(DIST_DIR, path)

    index_file = os.path.join(DIST_DIR, 'index.html')
    if os.path.exists(index_file):
        return send_from_directory(DIST_DIR, 'index.html')

    return jsonify({"status": "ok", "service": "PrepPrint API"}), 200


if __name__ == '__main__':
    app.run(host='0.0.0.0', port=PORT, debug=(ENVIRONMENT == "development"))