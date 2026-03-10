"""
MCQ Engine Module
Core logic for generating MCQs, Short Notes, and Key Terms from document text.
Supports OpenAI GPT-3.5/4 and rule-based fallbacks.
"""

import os
import re
import json
import random
from typing import Optional
from collections import Counter
from dotenv import load_dotenv

load_dotenv()


def chunk_text(text: str, max_chunk_size: int = 3000) -> list[str]:
    """
    Split text into overlapping chunks to stay within token limits.
    Uses paragraph boundaries for cleaner splits.
    """
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    chunks = []
    current_chunk = ""

    for para in paragraphs:
        if len(current_chunk) + len(para) < max_chunk_size:
            current_chunk += "\n\n" + para
        else:
            if current_chunk.strip():
                chunks.append(current_chunk.strip())
            current_chunk = para

    if current_chunk.strip():
        chunks.append(current_chunk.strip())

    return chunks if chunks else [text[:max_chunk_size]]


# ════════════════════════════════════════════════════════════════════════════════
#  MCQ GENERATION
# ════════════════════════════════════════════════════════════════════════════════

def build_prompt(text_chunk: str, num_questions: int, difficulty: str, topic: str) -> str:
    """Build the prompt for OpenAI to generate MCQs from a text chunk."""
    difficulty_instructions = {
        "easy": "Focus on basic facts, definitions, and straightforward recall questions.",
        "medium": "Include application, comprehension, and moderate reasoning questions.",
        "hard": "Include complex analysis, evaluation, and multi-step reasoning questions.",
    }

    difficulty_hint = difficulty_instructions.get(
        difficulty.lower(), difficulty_instructions["medium"]
    )

    prompt = f"""You are an expert educator and assessment designer. Generate {num_questions} high-quality multiple choice questions (MCQs) from the provided text.

Topic/Subject: {topic if topic else "General"}
Difficulty Level: {difficulty.upper()}
Instructions: {difficulty_hint}

Rules:
1. Each question must have exactly 4 options (A, B, C, D).
2. Only ONE option should be correct.
3. Distractors must be plausible but clearly incorrect.
4. Questions must be based solely on the provided text.
5. Do NOT repeat questions.
6. Return ONLY valid JSON - no extra text or markdown.

Return format (strict JSON array):
[
  {{
    "question": "Question text here?",
    "options": {{
      "A": "Option A text",
      "B": "Option B text",
      "C": "Option C text",
      "D": "Option D text"
    }},
    "correct_answer": "A",
    "explanation": "Brief explanation of why this is correct."
  }}
]

TEXT:
{text_chunk}

JSON OUTPUT:"""

    return prompt


def generate_mcqs_openai(
    text: str,
    num_questions: int = 10,
    difficulty: str = "medium",
    topic: str = "",
    model: str = "gpt-3.5-turbo",
) -> list[dict]:
    """Generate MCQs using OpenAI Chat Completions API."""
    try:
        from openai import OpenAI

        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key or api_key == "your_openai_api_key_here":
            raise ValueError("OpenAI API key not configured")

        client = OpenAI(api_key=api_key)

    except ImportError:
        raise RuntimeError("openai package not installed. Run: pip install openai")

    chunks = chunk_text(text)
    all_mcqs = []
    qs_per_chunk = max(1, num_questions // len(chunks))
    remainder = num_questions - qs_per_chunk * len(chunks)

    for i, chunk in enumerate(chunks):
        chunk_qs = qs_per_chunk + (1 if i < remainder else 0)
        if chunk_qs == 0 or len(all_mcqs) >= num_questions:
            break

        prompt = build_prompt(chunk, chunk_qs, difficulty, topic)

        try:
            response = client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": "You are an expert MCQ generator. Always return valid JSON arrays only."},
                    {"role": "user", "content": prompt},
                ],
                temperature=0.7,
                max_tokens=2000,
            )

            raw = response.choices[0].message.content.strip()
            json_match = re.search(r"\[.*\]", raw, re.DOTALL)
            if json_match:
                mcqs = json.loads(json_match.group())
                all_mcqs.extend(mcqs)

        except json.JSONDecodeError as e:
            print(f"[MCQ Engine] JSON parse error in chunk {i}: {e}")
            continue
        except Exception as e:
            print(f"[MCQ Engine] API error in chunk {i}: {e}")
            raise

    return all_mcqs[:num_questions]


def generate_mcqs_rule_based(
    text: str,
    num_questions: int = 5,
    difficulty: str = "medium",
) -> list[dict]:
    """Rule-based MCQ generation fallback."""
    sentences = [
        s.strip()
        for s in re.split(r"[.!?]", text)
        if len(s.strip()) > 40 and len(s.strip()) < 300
    ]

    if not sentences:
        return []

    random.shuffle(sentences)
    mcqs = []

    for i, sentence in enumerate(sentences[:num_questions]):
        words = sentence.split()
        if len(words) < 6:
            continue

        key_terms = [w for w in words if len(w) > 5 and w.isalpha()]
        if not key_terms:
            continue

        answer_word = random.choice(key_terms)
        question_text = sentence.replace(answer_word, "______", 1)

        all_terms = list(
            set(w for w in text.split() if len(w) > 5 and w.isalpha() and w != answer_word)
        )
        random.shuffle(all_terms)
        distractors = all_terms[:3]

        if len(distractors) < 3:
            distractors += ["Option B", "Option C", "Option D"][: 3 - len(distractors)]

        options_list = [answer_word] + distractors[:3]
        random.shuffle(options_list)
        correct_key = ["A", "B", "C", "D"][options_list.index(answer_word)]

        mcqs.append(
            {
                "question": f"Fill in the blank: {question_text}?",
                "options": {
                    "A": options_list[0],
                    "B": options_list[1],
                    "C": options_list[2],
                    "D": options_list[3],
                },
                "correct_answer": correct_key,
                "explanation": f'The correct answer is "{answer_word}" based on the document content.',
            }
        )

    return mcqs[:num_questions]


def generate_mcqs(
    text: str,
    num_questions: int = 10,
    difficulty: str = "medium",
    topic: str = "",
    use_openai: bool = True,
) -> list[dict]:
    """Main MCQ generation function."""
    if not text.strip():
        raise ValueError("Document text is empty")

    if use_openai:
        try:
            return generate_mcqs_openai(text, num_questions, difficulty, topic)
        except (ValueError, RuntimeError) as e:
            print(f"[MCQ Engine] OpenAI unavailable: {e}. Using rule-based fallback.")
            return generate_mcqs_rule_based(text, num_questions, difficulty)
        except Exception as e:
            print(f"[MCQ Engine] Unexpected error: {e}. Using fallback.")
            return generate_mcqs_rule_based(text, num_questions, difficulty)
    else:
        return generate_mcqs_rule_based(text, num_questions, difficulty)


# ════════════════════════════════════════════════════════════════════════════════
#  SHORT NOTES GENERATION
# ════════════════════════════════════════════════════════════════════════════════

def generate_notes_openai(text: str, topic: str = "") -> dict:
    """Generate structured short notes using OpenAI."""
    try:
        from openai import OpenAI

        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key or api_key == "your_openai_api_key_here":
            raise ValueError("OpenAI API key not configured")

        client = OpenAI(api_key=api_key)
    except ImportError:
        raise RuntimeError("openai package not installed")

    prompt = f"""You are an expert educator. Create concise, well-structured short notes from the provided text.

Topic: {topic if topic else "General"}

Rules:
1. Organize notes into clear sections with headings.
2. Use bullet points for key facts.
3. Keep each point brief (1-2 sentences max).
4. Include important definitions, formulas, and concepts.
5. Return ONLY valid JSON.

Return format:
{{
  "title": "Main Topic Title",
  "sections": [
    {{
      "heading": "Section Heading",
      "points": ["Point 1", "Point 2", "Point 3"]
    }}
  ],
  "summary": "A 2-3 sentence overall summary."
}}

TEXT:
{text[:4000]}

JSON OUTPUT:"""

    try:
        response = client.chat.completions.create(
            model="gpt-3.5-turbo",
            messages=[
                {"role": "system", "content": "You are an expert note-maker. Always return valid JSON only."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.5,
            max_tokens=2000,
        )

        raw = response.choices[0].message.content.strip()
        json_match = re.search(r"\{.*\}", raw, re.DOTALL)
        if json_match:
            return json.loads(json_match.group())
    except Exception as e:
        print(f"[Notes Engine] OpenAI error: {e}")
        raise

    return {}


def generate_notes_rule_based(text: str, topic: str = "") -> dict:
    """Generate short notes using rule-based text processing."""
    sentences = [s.strip() for s in re.split(r"[.!?]", text) if len(s.strip()) > 30]

    # Split into sections of ~5 sentences
    sections = []
    section_size = max(3, min(6, len(sentences) // 4))

    for i in range(0, len(sentences), section_size):
        chunk = sentences[i:i + section_size]
        if not chunk:
            continue

        # Find a heading from the first sentence
        first = chunk[0].strip()
        heading_words = [w for w in first.split()[:6] if w.isalpha()]
        heading = " ".join(heading_words).title() if heading_words else f"Section {len(sections) + 1}"

        points = []
        for s in chunk:
            s = s.strip()
            if len(s) > 20:
                # Truncate very long sentences
                if len(s) > 200:
                    s = s[:197] + "..."
                points.append(s)

        if points:
            sections.append({
                "heading": heading,
                "points": points
            })

    # Limit to 6 sections max
    sections = sections[:6]

    # Create summary from first few sentences
    summary_sentences = sentences[:3] if len(sentences) >= 3 else sentences
    summary = ". ".join(s.strip() for s in summary_sentences)
    if len(summary) > 300:
        summary = summary[:297] + "..."

    return {
        "title": topic if topic else "Document Summary",
        "sections": sections,
        "summary": summary
    }


def generate_short_notes(text: str, topic: str = "", use_openai: bool = True) -> dict:
    """Main short notes generation function."""
    if not text.strip():
        raise ValueError("Document text is empty")

    if use_openai:
        try:
            return generate_notes_openai(text, topic)
        except Exception as e:
            print(f"[Notes Engine] Falling back to rule-based: {e}")
            return generate_notes_rule_based(text, topic)
    else:
        return generate_notes_rule_based(text, topic)


# ════════════════════════════════════════════════════════════════════════════════
#  KEY TERMS / HIGHLIGHTED WORDS EXTRACTION
# ════════════════════════════════════════════════════════════════════════════════

STOP_WORDS = {
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for",
    "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
    "being", "have", "has", "had", "do", "does", "did", "will", "would",
    "could", "should", "may", "might", "shall", "can", "need", "dare",
    "ought", "used", "it", "its", "this", "that", "these", "those",
    "i", "me", "my", "myself", "we", "our", "ours", "you", "your",
    "he", "him", "his", "she", "her", "they", "them", "their", "what",
    "which", "who", "whom", "when", "where", "why", "how", "all", "each",
    "every", "both", "few", "more", "most", "other", "some", "such", "no",
    "not", "only", "own", "same", "so", "than", "too", "very", "just",
    "because", "as", "until", "while", "during", "before", "after", "above",
    "below", "between", "through", "into", "about", "also", "then", "there",
    "here", "if", "else", "when", "up", "out", "off", "over", "under",
    "again", "further", "once", "any", "now", "new", "one", "two", "first",
    "last", "many", "much", "well", "back", "even", "still", "way", "take",
    "come", "make", "like", "long", "great", "little", "right", "old", "big",
    "high", "different", "small", "large", "next", "early", "young", "important",
    "public", "bad", "use", "said", "using", "based", "called", "known",
    "however", "within", "since", "given", "thus", "hence", "therefore",
    "although", "another", "across", "along", "among", "around", "behind",
    "beside", "besides", "beyond", "following", "per", "upon", "via",
}


def extract_keywords_openai(text: str, topic: str = "") -> list[dict]:
    """Extract key terms using OpenAI."""
    try:
        from openai import OpenAI

        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key or api_key == "your_openai_api_key_here":
            raise ValueError("OpenAI API key not configured")

        client = OpenAI(api_key=api_key)
    except ImportError:
        raise RuntimeError("openai package not installed")

    prompt = f"""You are an expert educator. Extract the most important key terms and concepts from the provided text.

Topic: {topic if topic else "General"}

Rules:
1. Extract 10-20 important terms/concepts.
2. For each term, provide a brief definition/explanation (1-2 sentences).
3. Rate importance from 1-5 (5 = most important).
4. Return ONLY valid JSON.

Return format:
[
  {{
    "term": "Key Term",
    "definition": "Brief explanation of this term.",
    "importance": 5
  }}
]

TEXT:
{text[:4000]}

JSON OUTPUT:"""

    try:
        response = client.chat.completions.create(
            model="gpt-3.5-turbo",
            messages=[
                {"role": "system", "content": "You are an expert term extractor. Always return valid JSON arrays only."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.4,
            max_tokens=2000,
        )

        raw = response.choices[0].message.content.strip()
        json_match = re.search(r"\[.*\]", raw, re.DOTALL)
        if json_match:
            return json.loads(json_match.group())
    except Exception as e:
        print(f"[Keywords Engine] OpenAI error: {e}")
        raise

    return []


def extract_keywords_rule_based(text: str) -> list[dict]:
    """Extract key terms using frequency-based analysis."""
    # Tokenize and clean
    words = re.findall(r'\b[a-zA-Z]{4,}\b', text.lower())

    # Remove stop words
    filtered = [w for w in words if w not in STOP_WORDS]

    # Count frequencies
    freq = Counter(filtered)

    # Get bigrams (two-word phrases)
    text_lower = text.lower()
    bigram_words = re.findall(r'\b[a-zA-Z]{3,}\b', text_lower)
    bigrams = []
    for i in range(len(bigram_words) - 1):
        w1, w2 = bigram_words[i], bigram_words[i + 1]
        if w1 not in STOP_WORDS and w2 not in STOP_WORDS:
            bigrams.append(f"{w1} {w2}")

    bigram_freq = Counter(bigrams)

    # Combine results
    results = []

    # Add top single words
    for word, count in freq.most_common(15):
        # Find original casing
        pattern = re.compile(re.escape(word), re.IGNORECASE)
        match = pattern.search(text)
        original = match.group() if match else word

        # Find a sentence containing this word for context
        context = ""
        sentences = re.split(r'[.!?]', text)
        for s in sentences:
            if word in s.lower() and len(s.strip()) > 20:
                context = s.strip()
                if len(context) > 150:
                    context = context[:147] + "..."
                break

        importance = min(5, max(1, count // 2))

        results.append({
            "term": original.title(),
            "definition": context if context else f"Appears {count} times in the document.",
            "importance": importance
        })

    # Add top bigrams
    for phrase, count in bigram_freq.most_common(5):
        if count >= 2:
            importance = min(5, max(2, count))
            results.append({
                "term": phrase.title(),
                "definition": f"Key phrase appearing {count} times in the document.",
                "importance": importance
            })

    # Sort by importance (descending), then alphabetically
    results.sort(key=lambda x: (-x["importance"], x["term"]))

    return results[:20]


def extract_keywords(text: str, topic: str = "", use_openai: bool = True) -> list[dict]:
    """Main keyword extraction function."""
    if not text.strip():
        raise ValueError("Document text is empty")

    if use_openai:
        try:
            return extract_keywords_openai(text, topic)
        except Exception as e:
            print(f"[Keywords Engine] Falling back to rule-based: {e}")
            return extract_keywords_rule_based(text)
    else:
        return extract_keywords_rule_based(text)
