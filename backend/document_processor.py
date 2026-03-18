"""
Document Processor Module
Handles text extraction from PDF, PowerPoint, and Image files.
"""

import os
import re
import pdfplumber
import PyPDF2
from pptx import Presentation


def extract_text_from_pdf(file_path: str) -> str:
    """
    Extract text from a PDF file using pdfplumber (primary) and PyPDF2 (fallback).
    Returns the extracted text as a single string.
    """
    text = ""

    try:
        with pdfplumber.open(file_path) as pdf:
            for page in pdf.pages:
                page_text = page.extract_text()
                if page_text:
                    text += page_text + "\n\n"
        if text.strip():
            return clean_text(text)
    except Exception as e:
        print(f"[pdfplumber] Error: {e}. Falling back to PyPDF2...")

    try:
        with open(file_path, "rb") as f:
            reader = PyPDF2.PdfReader(f)
            for page in reader.pages:
                page_text = page.extract_text()
                if page_text:
                    text += page_text + "\n\n"
    except Exception as e:
        print(f"[PyPDF2] Error: {e}")

    return clean_text(text)


def extract_text_from_pptx(file_path: str) -> str:
    """
    Extract text from a PowerPoint (.pptx) file.
    Extracts text from all slide shapes including titles, text bodies, and tables.
    Returns the extracted text as a single string.
    """
    text_parts = []

    try:
        prs = Presentation(file_path)

        for slide_num, slide in enumerate(prs.slides, start=1):
            slide_text = []
            slide_text.append(f"--- Slide {slide_num} ---")

            for shape in slide.shapes:
                if shape.has_text_frame:
                    for para in shape.text_frame.paragraphs:
                        para_text = " ".join(
                            run.text for run in para.runs if run.text.strip()
                        )
                        if para_text.strip():
                            slide_text.append(para_text.strip())

                if shape.has_table:
                    for row in shape.table.rows:
                        row_text = " | ".join(
                            cell.text.strip() for cell in row.cells if cell.text.strip()
                        )
                        if row_text.strip():
                            slide_text.append(row_text)

            text_parts.append("\n".join(slide_text))

    except Exception as e:
        raise RuntimeError(f"Failed to process PPTX: {e}")

    return clean_text("\n\n".join(text_parts))


def extract_text_from_image(file_path: str) -> str:
    """
    Extract text from an image file (JPG, PNG) using OCR.
    Tries pytesseract first, then falls back to basic Pillow metadata.
    """
    text = ""

    try:
        from PIL import Image
        img = Image.open(file_path)

        try:
            import pytesseract
            text = pytesseract.image_to_string(img)
        except ImportError:
            print("[OCR] pytesseract not installed. Trying basic extraction...")
            text = _basic_image_description(img)
        except Exception as e:
            print(f"[OCR] pytesseract error: {e}. Trying basic extraction...")
            text = _basic_image_description(img)

    except ImportError:
        raise RuntimeError("Pillow (PIL) is required for image processing. Run: pip install Pillow")
    except Exception as e:
        raise RuntimeError(f"Failed to process image: {e}")

    return clean_text(text)


def _basic_image_description(img) -> str:
    """Fallback: generate basic info about the image when OCR is unavailable."""
    width, height = img.size
    mode = img.mode
    fmt = img.format or "Unknown"
    info_parts = [
        f"Image format: {fmt}",
        f"Dimensions: {width}x{height} pixels",
        f"Color mode: {mode}",
    ]

    if hasattr(img, 'info'):
        for key, val in img.info.items():
            if isinstance(val, str) and len(val) < 500:
                info_parts.append(f"{key}: {val}")

    return "\n".join(info_parts)


def clean_text(text: str) -> str:
    """
    Clean and normalize extracted text:
    - Remove excessive whitespace
    - Remove non-printable characters
    - Normalize line breaks
    """
    if not text:
        return ""

    text = re.sub(r"[^\x20-\x7E\n\t\u00C0-\u024F]", " ", text)
    text = re.sub(r" {2,}", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)

    return text.strip()


def get_file_type(filename: str) -> str:
    """
    Determine file type from filename extension.
    Returns 'pdf', 'pptx', 'image', or raises ValueError for unsupported types.
    """
    ext = os.path.splitext(filename)[1].lower()
    if ext == ".pdf":
        return "pdf"
    elif ext in (".pptx", ".ppt"):
        return "pptx"
    elif ext in (".jpg", ".jpeg", ".png"):
        return "image"
    elif ext == ".txt":
        return "text"
    else:
        raise ValueError(f"Unsupported file type: {ext}")


def process_document(file_path: str, filename: str) -> dict:
    """
    Main entry point for processing an uploaded document.
    Detects file type and extracts text accordingly.

    Returns:
        dict with keys: text, file_type, word_count, char_count
    """
    file_type = get_file_type(filename)

    if file_type == "pdf":
        text = extract_text_from_pdf(file_path)
    elif file_type == "pptx":
        text = extract_text_from_pptx(file_path)
    elif file_type == "image":
        text = extract_text_from_image(file_path)
    elif file_type == "text":
        with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
            text = f.read()
    else:
        raise ValueError(f"Unsupported file type: {file_type}")

    if not text.strip():
        raise ValueError("No readable text could be extracted from the document.")

    return {
        "text": text,
        "file_type": file_type,
        "word_count": len(text.split()),
        "char_count": len(text),
    }
