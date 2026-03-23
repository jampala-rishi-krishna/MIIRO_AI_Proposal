from fastapi import FastAPI, File, UploadFile, HTTPException, Depends, Header
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
import sys
import warnings
import sys
import os, json, tempfile, shutil, re, math
from datetime import datetime
from urllib.parse import quote
from sqlalchemy.orm import Session
from database import get_db, Solution as DBSolution
import asyncio
from groq import Groq
from dotenv import load_dotenv
import logging
import PyPDF2
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml.shared import OxmlElement, qn
import requests,base64
from fastapi import Request
import asyncio
import time

app = FastAPI(title="RFP Solution Generator")

# Include upload routes
from upload_routes import router as upload_router
app.include_router(upload_router)

# Include tenders routes
try:
    from tenders_routes import router as tenders_router
    app.include_router(tenders_router)
except Exception as e:
    print(f"[WARN] Tenders routes not loaded: {e}")

# Include wishlist routes
try:
    from wishlist_routes import router as wishlist_router
    app.include_router(wishlist_router)
except Exception as e:
    print(f"[WARN] Wishlist routes not loaded: {e}")

# Ensure DB tables for tenders and wishlists exist on startup
try:
    from database import ensure_tenders_table, ensure_wishlists_table

    @app.on_event("startup")
    async def _startup_tables():
        try:
            ensure_tenders_table()
            ensure_wishlists_table()
        except Exception as e:
            print(f"[WARN] ensure_tables failed: {e}")
except Exception as e:
    print(f"[WARN] Could not register startup hook for tables: {e}")

load_dotenv()

# Basic logging configuration
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO").upper()
if not logging.getLogger().handlers:
    logging.basicConfig(
        level=getattr(logging, LOG_LEVEL, logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s - %(message)s"
    )
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("urllib3").setLevel(logging.WARNING)

warnings.filterwarnings("ignore", category=DeprecationWarning, module="langchain_pinecone")

GROQ_API_KEY = os.getenv("GROQ_API_KEY")
if not GROQ_API_KEY:
    raise ValueError("GROQ_API_KEY environment variable is required")

GROQ_MODEL = os.getenv("GROQ_MODEL", "moonshotai/kimi-k2-instruct")
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if o.strip()]
MAX_FILE_SIZE_MB = int(os.getenv("MAX_FILE_SIZE_MB", "10"))
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024

app.add_middleware(
    CORSMiddleware,
    allow_origins = ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

groq_client = Groq(api_key=GROQ_API_KEY, max_retries=0)

def safe_print(*args, **kwargs) -> None:
    try:
        print(*args, **kwargs)
    except UnicodeEncodeError:
        enc = getattr(sys.stdout, "encoding", None) or "utf-8"
        sanitized_args = []
        for a in args:
            try:
                sanitized_args.append(str(a).encode(enc, errors="replace").decode(enc, errors="replace"))
            except Exception:
                sanitized_args.append(repr(a))
        try:
            print(*sanitized_args, **kwargs)
        except Exception:
            try:
                sys.stdout.write(" ".join(sanitized_args) + "\n")
            except Exception:
                pass

class GeneratedSolution(BaseModel):
    title: str
    date: str
    hotel_brand_info: Optional[dict] = None
    general_group_information: Optional[dict] = None
    accommodation: Optional[dict] = None
    meeting_and_event_details: Optional[dict] = None
    food_and_beverage: Optional[dict] = None
    transfers: Optional[dict] = None
    payment_terms: Optional[dict] = None
    cancellation_and_attrition: Optional[dict] = None
    billing_instructions: Optional[dict] = None
    legal_clauses: Optional[dict] = None
    signatures: Optional[dict] = None
    quick_reply_email: Optional[str] = None

class GenerateTextBody(BaseModel):
    text: str
    method: Optional[str] = "knowledgeBase"
    knowledge_base: Optional[str] = None

class SolutionResponse(BaseModel):
    solution: GeneratedSolution
    retrieval_info: Optional[dict] = None

# Document extraction functions
def extract_text_from_pdf(file_path: str) -> str:
    """Extract text from PDF file"""
    text = ""
    try:
        with open(file_path, 'rb') as file:
            pdf_reader = PyPDF2.PdfReader(file)
            for page in pdf_reader.pages:
                text += page.extract_text() + "\n"
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error reading PDF: {str(e)}")
    return text

def extract_text_from_docx(file_path: str) -> str:
    """Extract text from Word document"""
    text = ""
    try:
        doc = Document(file_path)
        for paragraph in doc.paragraphs:
            text += paragraph.text + "\n"
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Error reading Word document: {str(e)}")
    return text

def _get_logo_path() -> str:
    """Resolve absolute path to AIONOS_logo.png at project root."""
    backend_dir = os.path.dirname(os.path.abspath(__file__))
    project_root = os.path.dirname(backend_dir)
    # Prefer the MIIR0 logo placed in frontend assets if available
    candidates = [
        os.path.join(project_root, 'frontend', 'src', 'assets', 'MIIRO_logo.png'),
        os.path.join(project_root, 'frontend', 'public', 'MIIRO_logo.png'),
        os.path.join(project_root, 'AIONOS_logo.png'),
    ]
    for p in candidates:
        if os.path.exists(p):
            return p
    # Fallback to empty string (caller should handle missing file)
    return ''

def _add_page_number_footer(doc: Document) -> None:
    section = doc.sections[0]
    footer = section.footer
    paragraph = footer.paragraphs[0] if footer.paragraphs else footer.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER

    def _add_field(run, fld_char_type):
        fld = OxmlElement('w:fldChar')
        fld.set(qn('w:fldCharType'), fld_char_type)
        run._r.append(fld)

    r1 = paragraph.add_run("Page ")
    r_page_begin = paragraph.add_run()
    _add_field(r_page_begin, 'begin')
    instr_page = OxmlElement('w:instrText')
    instr_page.set(qn('xml:space'), 'preserve')
    instr_page.text = ' PAGE '
    r_page_begin._r.append(instr_page)
    r_page_sep = paragraph.add_run()
    _add_field(r_page_sep, 'separate')
    r_page_text = paragraph.add_run()
    _add_field(r_page_text, 'end')

    r2 = paragraph.add_run(" of ")

    r_nump_begin = paragraph.add_run()
    _add_field(r_nump_begin, 'begin')
    instr_nump = OxmlElement('w:instrText')
    instr_nump.set(qn('xml:space'), 'preserve')
    instr_nump.text = ' NUMPAGES '
    r_nump_begin._r.append(instr_nump)
    r_nump_sep = paragraph.add_run()
    _add_field(r_nump_sep, 'separate')
    r_nump_text = paragraph.add_run()
    _add_field(r_nump_text, 'end')

def _extract_and_parse_json(response_text: str) -> dict:
    """Extract and parse JSON from LLM response with aggressive error handling."""
    json_start = response_text.find("```json")
    json_end = response_text.rfind("```")
    if json_start != -1 and json_end != -1 and json_end > json_start:
        json_str = response_text[json_start + len("```json"):json_end].strip()
    else:
        brace_start = response_text.find('{')
        brace_end = response_text.rfind('}')
        if brace_start == -1 or brace_end == -1:
            raise ValueError("No JSON found in response")
        json_str = response_text[brace_start:brace_end+1]
    
    json_str = json_str.strip()
    if not json_str.startswith('{'):
        first_brace = json_str.find('{')
        if first_brace != -1:
            json_str = json_str[first_brace:]
    
    json_str = re.sub(r',(\s*[}\]])', r'\1', json_str)
    
    try:
        return json.loads(json_str)
    except json.JSONDecodeError as e:
        safe_print(f"[WARN] JSON parse error: {e}")
        safe_print(f"[DEBUG] JSON string (first 500 chars): {json_str[:500]}")
        try:
            from json_repair import repair_json
            repaired = repair_json(json_str)
            if repaired and repaired != json_str:
                safe_print("[INFO] JSON repair applied successfully.")
                return json.loads(repaired)
        except ModuleNotFoundError:
            safe_print("[INFO] json_repair library not available; skipping repair.")
        except Exception as repair_exc:
            safe_print(f"[WARN] JSON repair failed: {repair_exc}")
        raise

_RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}
_LLM_RETRY_DELAY_SECONDS = 3
_LLM_MAX_RETRIES = 8

def _should_retry_exception(exc: Exception) -> bool:
    status = getattr(exc, "status_code", None) or getattr(exc, "http_status", None)
    if status in _RETRYABLE_STATUS_CODES:
        return True
    message = str(exc).lower()
    if "429" in message or "rate limit" in message:
        return True
    if any(term in message for term in ["temporarily unavailable", "timeout", "overload"]):
        return True
    return False

async def async_llm_complete(messages: List[dict], temperature: float = 0.3, max_tokens: int = 8000) -> str:
    """Async wrapper for Groq LLM completion with custom retry backoff."""
    def _call_with_retries() -> str:
        last_error: Exception | None = None
        for attempt in range(1, _LLM_MAX_RETRIES + 1):
            try:
                response = groq_client.chat.completions.create(
                    model=GROQ_MODEL,
                    messages=messages,
                    temperature=temperature,
                    max_tokens=max_tokens
                )
                return response.choices[0].message.content or ""
            except Exception as exc:
                last_error = exc
                if attempt >= _LLM_MAX_RETRIES or not _should_retry_exception(exc):
                    raise
                safe_print(
                    f"[WARN] LLM request failed (attempt {attempt}/{_LLM_MAX_RETRIES}); "
                    f"retrying in {_LLM_RETRY_DELAY_SECONDS} seconds..."
                )
                time.sleep(_LLM_RETRY_DELAY_SECONDS)
        if last_error:
            raise last_error
        raise RuntimeError("LLM completion failed without raising an explicit exception")

    return await asyncio.to_thread(_call_with_retries)

# MIIRO Hotel Proposal Schema
HOTEL_PROPOSAL_SCHEMA = {
    "title": "",
    "date": "",
    "hotel_brand_info": {
        "brand_overview": "",
        "locations": []
    },
    "general_group_information": {
        "client_name": "",
        "agency_name": "",
        "group_type": "",
        "purpose_of_stay": "",
        "stay_dates": "",
        "nights": "",
        "pax": "",
        "rooms_required": ""
    },
    "accommodation": {
        "room_block_summary": "",
        "room_types": [],
        "room_inclusions": [],
        "checkin_checkout_policy": {
            "standard_checkin": "",
            "standard_checkout": "",
            "early_checkin_policy": "",
            "late_checkout_policy": ""
        }
    },
    "meeting_and_event_details": {
        "summary": "",
        "venues": []
    },
    "food_and_beverage": {
        "summary": "",
        "restaurants": [],
        "group_menus": [],
        "coffee_breaks": "",
        "working_lunch": "",
        "dinner_options": ""
    },
    "transfers": {
        "availability": "",
        "note": ""
    },
    "payment_terms": {
        "schedule": [],
        "final_payment_deadline": "",
        "currency_note": ""
    },
    "cancellation_and_attrition": {
        "cancellation_policy": [],
        "attrition_policy": []
    },
    "billing_instructions": {
        "master_bill_items": [],
        "guest_pays": [],
        "tax_information": ""
    },
    "legal_clauses": {
        "force_majeure": "",
        "liability_clause": "",
        "jurisdiction": "",
        "contract_validity": ""
    },
    "signatures": {
        "hotel_representative": "",
        "client_representative": ""
    },
    "quick_reply_email": ""
}

SYSTEM_PROMPT_HOTEL = """
You are a Senior Hospitality Proposal Writer for MIIRO Hotels.

Generate ONLY contract-ready, hotel-industry-grade proposals based on the JSON schema provided.

Rules:
1. NEVER hallucinate property-specific commercial info (menus, floor plans, AV specs, pricing).
2. Use publicly available MIIRO Hotels brand info:
   - MIIRO Hotels exists in Barcelona, Gstaad, London, Paris, Vienna.
   - Hotels are lifestyle-focused with local design, curated restaurants.
3. If details are not publicly available, use STANDARD GLOBAL HOTEL PRACTICES.
4. Required sections must always be full-length and detailed.
5. Output MUST BE valid JSON exactly matching the schema.
6. For `accommodation.room_types`: ALWAYS return an array of OBJECTS. Each object MUST include the keys: `type`, `count`, `rate`, and `total`. Do NOT return plain strings for room types.
7. For `food_and_beverage.restaurants` and `food_and_beverage.group_menus`: prefer structured objects. Example restaurant object: {"name": "Lokal", "cuisine": "Modern European", "capacity": "90 covers", "private_room": "Yes"}. Example group_menu object: {"type": "Working Breakfast", "description": "...", "duration": "07:30-09:30"}.
8. For `quick_reply_email`: Generate a polite, professional email draft summarizing the key proposal details (dates, rates, concessions) for the client.
"""

def detect_context(rfp_text: str) -> dict:
    """Detect RFP context and characteristics"""
    return {
        "is_mice": any(k in rfp_text.lower() for k in ["conference", "meeting", "mice", "banquet", "event"]),
        "is_corporate": any(k in rfp_text.lower() for k in ["corporate", "company", "business", "team"]),
        "through_agent": any(k in rfp_text.lower() for k in ["agency", "agent", "tmc", "travel management"])
    }

def build_hotel_user_prompt(rfp_text: str) -> str:
    """Build the hotel proposal generation user prompt"""
    context = detect_context(rfp_text)
    return f"""
Using the HOTEL PROPOSAL SCHEMA, generate a complete hotel/MICE proposal for MIIRO Hotels based on:

<<< CLIENT RFP INPUT >>>
{rfp_text}

<<< CONTEXT DETECTED >>>
MICE Event: {context['is_mice']}
Corporate Group: {context['is_corporate']}
Through Agency: {context['through_agent']}

Rules:
- Fill every field in the schema.
- Expand content using MIIRO Hotels public brand identity.
- Use realistic hospitality contract norms when data is unavailable.
- Output strictly VALID JSON matching the schema provided.
- Include all required sections: general group info, accommodation, meeting spaces, F&B, transfers, payment terms, cancellation, billing, and legal clauses.
- Make the proposal contract-ready and professional.

Schema to follow:
{json.dumps(HOTEL_PROPOSAL_SCHEMA, indent=2)}
"""

def extract_json_from_markdown(response_text: str) -> str:
    """Extract JSON from markdown code blocks"""
    json_start = response_text.find("```json")
    json_end = response_text.rfind("```")
    if json_start != -1 and json_end != -1 and json_end > json_start:
        return response_text[json_start + len("```json"):json_end].strip()
    
    brace_start = response_text.find('{')
    brace_end = response_text.rfind('}')
    if brace_start != -1 and brace_end != -1:
        return response_text[brace_start:brace_end+1]
    
    return response_text

def missing_sections_exist(data: dict) -> bool:
    """Check if any major schema sections are empty or missing required content"""
    required_sections = [
        "title", "date", "general_group_information", "accommodation", 
        "meeting_and_event_details", "food_and_beverage", "payment_terms"
    ]
    
    for section in required_sections:
        if section not in data or not data[section]:
            return True
        
        # Check if section is a dict and has empty string values
        if isinstance(data[section], dict):
            for key, value in data[section].items():
                if isinstance(value, str) and not value.strip():
                    return True
    
    return False

async def analyze_rfp_with_groq(rfp_text: str, proposal_type: str = "hotel_mice", use_rag: bool = True, knowledge_base: Optional[str] = None):
    """Generate MIIRO hotel proposal JSON with validation and retry logic."""
    
    try:
        # Single LLM call to generate complete hotel proposal
        safe_print("[INFO] Generating MIIRO hotel proposal via Groq LLM...")
        
        user_prompt = build_hotel_user_prompt(rfp_text)
        
        response_text = await async_llm_complete(
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT_HOTEL},
                {"role": "user", "content": user_prompt}
            ],
            temperature=0.3,
            max_tokens=12000,
        )
        
        safe_print(f"\n=== LLM RESPONSE PREVIEW ===\n{response_text[:300]}\n...\n")
        
        # Try to extract and parse JSON
        try:
            cleaned_json = extract_json_from_markdown(response_text)
            solution_data = json.loads(cleaned_json)
        except json.JSONDecodeError:
            safe_print("[WARN] Initial JSON parse failed, attempting repair...")
            try:
                cleaned_json = extract_json_from_markdown(response_text)
                solution_data = json.loads(cleaned_json)
            except:
                safe_print("[ERROR] JSON parsing failed after repair attempt")
                raise ValueError("Could not parse LLM response as valid JSON")
        
        # Validate schema structure
        if not solution_data or "title" not in solution_data:
            safe_print("[WARN] Missing required fields in response")
            solution_data.setdefault("title", "MIIRO Hotel Group Proposal")
        
        if "date" not in solution_data:
            solution_data["date"] = datetime.now().strftime("%Y-%m-%d")
        
        # Check for missing sections and log warnings
        if missing_sections_exist(solution_data):
            safe_print("[WARN] Some schema sections may be incomplete")
        
        safe_print(f"[SUCCESS] Generated valid hotel proposal JSON ({len(str(solution_data))} chars)")
        
        return GeneratedSolution(**solution_data), None
        
    except Exception as e:
        safe_print(f"[FATAL ERROR] in analyze_rfp_with_groq: {str(e)}")
        import traceback
        traceback.print_exc()
        
        # Emergency fallback - return minimal valid structure
        fallback_solution = {
            "title": "MIIRO Hotel Proposal",
            "date": datetime.now().strftime("%Y-%m-%d"),
            "hotel_brand_info": {
                "brand_overview": "MIIRO Hotels - Lifestyle Hotel Group",
                "locations": ["Barcelona", "Gstaad", "London", "Paris", "Vienna"]
            },
            "general_group_information": {
                "client_name": "Client Name",
                "agency_name": "",
                "group_type": "Corporate Group",
                "purpose_of_stay": "To be determined",
                "stay_dates": "To be confirmed",
                "nights": "To be confirmed",
                "pax": "To be confirmed",
                "rooms_required": "To be confirmed"
            },
            "accommodation": {
                "room_block_summary": "Room block to be confirmed",
                "room_types": [],
                "room_inclusions": [],
                "checkin_checkout_policy": {
                    "standard_checkin": "15:00",
                    "standard_checkout": "11:00",
                    "early_checkin_policy": "Subject to availability",
                    "late_checkout_policy": "Subject to availability and charges"
                }
            },
            "meeting_and_event_details": {
                "summary": "Meeting details to be confirmed",
                "venues": []
            },
            "food_and_beverage": {
                "summary": "F&B options to be confirmed",
                "restaurants": [],
                "group_menus": [],
                "coffee_breaks": "Available",
                "working_lunch": "Available",
                "dinner_options": "Available"
            },
            "transfers": {
                "availability": "Available upon request",
                "note": "Contact hotel for transfer arrangements"
            },
            "payment_terms": {
                "schedule": [
                    {"milestone": "Upon confirmation", "amount": "50%"},
                    {"milestone": "7 days prior", "amount": "50%"}
                ],
                "final_payment_deadline": "7 days prior to arrival",
                "currency_note": "Prices in EUR unless otherwise specified"
            },
            "cancellation_and_attrition": {
                "cancellation_policy": [
                    "Free cancellation up to 30 days prior to arrival",
                    "50% charge for cancellations 15-29 days prior",
                    "100% charge for cancellations less than 14 days prior"
                ],
                "attrition_policy": [
                    "Room block rate applies to 80% of committed rooms",
                    "Additional charges for attrition below 80%"
                ]
            },
            "billing_instructions": {
                "master_bill_items": [
                    "Accommodation (master bill)",
                    "Meeting space rental (master bill)",
                    "Group food and beverage (master bill)"
                ],
                "guest_pays": [
                    "Mini bar",
                    "Phone charges",
                    "Laundry service",
                    "Personal expenses"
                ],
                "tax_information": "VAT/GST will be applied as per local regulations"
            },
            "legal_clauses": {
                "force_majeure": "Neither party shall be liable for failure to perform due to force majeure events beyond reasonable control.",
                "liability_clause": "Hotel liability limited to the total reservation value.",
                "jurisdiction": "Subject to the laws and jurisdiction of the hotel location.",
                "contract_validity": "This proposal valid for 72 hours from date of issue."
            },
            "signatures": {
                "hotel_representative": f"Error: {str(e)}",
                "client_representative": "Please contact hotel for revised proposal"
            }
        }
        return GeneratedSolution(**fallback_solution), None

# Document generation function
def create_word_document(solution: GeneratedSolution) -> str:
    """Create a Word document from the generated MIIRO hotel proposal"""
    doc = Document()
    
    # MIIRO Hotels branding: Gold + Black
    primary_color = RGBColor(184, 134, 11)  # Dark Gold
    secondary_color = RGBColor(0, 0, 0)      # Black
    brand_name = "MIIRO Hotels"

    # Make fields update on open
    try:
        settings = doc.settings
        update_fields = OxmlElement('w:updateFields')
        update_fields.set(qn('w:val'), 'true')
        settings.element.append(update_fields)
    except Exception:
        pass

    # Add page numbers in footer
    try:
        _add_page_number_footer(doc)
    except Exception:
        pass

    # Cover Page - Logo
    logo_path = _get_logo_path()
    if os.path.exists(logo_path):
        try:
            picture = doc.add_picture(logo_path, width=Inches(2.5))
            last_paragraph = doc.paragraphs[-1]
            last_paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        except Exception:
            pass
    
    # Brand name
    brand_p = doc.add_paragraph(brand_name)
    brand_run = brand_p.runs[0]
    brand_run.font.size = Pt(14)
    brand_run.font.color.rgb = primary_color
    brand_run.font.bold = True
    brand_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    
    # Proposal Title
    title_text = solution.title
    title = doc.add_heading(title_text, 0)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for run in title.runs:
        run.font.color.rgb = primary_color
    
    type_label = doc.add_paragraph("Hotel Group & MICE Proposal")
    type_run = type_label.runs[0]
    type_run.font.size = Pt(12)
    type_run.font.color.rgb = secondary_color
    type_label.alignment = WD_ALIGN_PARAGRAPH.CENTER
    
    date_p = doc.add_paragraph(solution.date)
    date_p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    doc.add_page_break()

    # Hotel Brand Information
    if solution.hotel_brand_info:
        doc.add_heading('MIIRO Hotels', level=1)
        brand_info = solution.hotel_brand_info
        if brand_info.get('brand_overview'):
            doc.add_paragraph(brand_info['brand_overview'])
        if brand_info.get('locations'):
            doc.add_paragraph('Locations:')
            for loc in brand_info['locations']:
                p = doc.add_paragraph(style='List Bullet')
                p.add_run(loc)

    # General Group Information
    if solution.general_group_information:
        doc.add_heading('General Group Information', level=1)
        ggi = solution.general_group_information
        if ggi.get('client_name'):
            doc.add_paragraph(f"Client Name: {ggi['client_name']}")
        if ggi.get('agency_name'):
            doc.add_paragraph(f"Agency Name: {ggi['agency_name']}")
        if ggi.get('group_type'):
            doc.add_paragraph(f"Group Type: {ggi['group_type']}")
        if ggi.get('purpose_of_stay'):
            doc.add_paragraph(f"Purpose of Stay: {ggi['purpose_of_stay']}")
        if ggi.get('stay_dates'):
            doc.add_paragraph(f"Dates: {ggi['stay_dates']}")
        if ggi.get('nights'):
            doc.add_paragraph(f"Nights: {ggi['nights']}")
        if ggi.get('pax'):
            doc.add_paragraph(f"Number of Guests: {ggi['pax']}")
        if ggi.get('rooms_required'):
            doc.add_paragraph(f"Rooms Required: {ggi['rooms_required']}")

    # Accommodation
    if solution.accommodation:
        doc.add_heading('Accommodation', level=1)
        acc = solution.accommodation
        if acc.get('room_block_summary'):
            doc.add_paragraph(acc['room_block_summary'])
        
        if acc.get('room_types'):
            doc.add_heading('Room Types', level=2)
            table = doc.add_table(rows=1, cols=4)
            table.style = 'Table Grid'
            hdr_cells = table.rows[0].cells
            hdr_cells[0].text = 'Room Type'
            hdr_cells[1].text = 'Count'
            hdr_cells[2].text = 'Rate'
            hdr_cells[3].text = 'Total'
            
            for room in acc['room_types']:
                row_cells = table.add_row().cells
                row_cells[0].text = str(room.get('type', '')) if isinstance(room, dict) else str(room)
                row_cells[1].text = str(room.get('count', '')) if isinstance(room, dict) else ''
                row_cells[2].text = str(room.get('rate', '')) if isinstance(room, dict) else ''
                row_cells[3].text = str(room.get('total', '')) if isinstance(room, dict) else ''
        
        if acc.get('room_inclusions'):
            doc.add_heading('Room Inclusions', level=2)
            for inclusion in acc['room_inclusions']:
                p = doc.add_paragraph(style='List Bullet')
                p.add_run(str(inclusion))
        
        if acc.get('checkin_checkout_policy'):
            doc.add_heading('Check-in / Check-out Policy', level=2)
            policy = acc['checkin_checkout_policy']
            if policy.get('standard_checkin'):
                doc.add_paragraph(f"Standard Check-in: {policy['standard_checkin']}")
            if policy.get('standard_checkout'):
                doc.add_paragraph(f"Standard Check-out: {policy['standard_checkout']}")
            if policy.get('early_checkin_policy'):
                doc.add_paragraph(f"Early Check-in: {policy['early_checkin_policy']}")
            if policy.get('late_checkout_policy'):
                doc.add_paragraph(f"Late Check-out: {policy['late_checkout_policy']}")

    # Meeting and Event Details
    if solution.meeting_and_event_details:
        doc.add_heading('Meeting & Event Details', level=1)
        med = solution.meeting_and_event_details
        if med.get('summary'):
            doc.add_paragraph(med['summary'])
        
        if med.get('venues'):
            doc.add_heading('Venues', level=2)
            for venue in med['venues']:
                if isinstance(venue, dict):
                    p = doc.add_paragraph(style='List Bullet')
                    venue_text = f"{venue.get('name', 'N/A')} - {venue.get('capacity', 'N/A')} pax"
                    if venue.get('setup'):
                        venue_text += f" ({venue['setup']})"
                    p.add_run(venue_text)

    # Food and Beverage
    if solution.food_and_beverage:
        doc.add_heading('Food & Beverage', level=1)
        fnb = solution.food_and_beverage
        if fnb.get('summary'):
            doc.add_paragraph(fnb['summary'])
        
        if fnb.get('restaurants'):
            doc.add_heading('Restaurants', level=2)
            for rest in fnb['restaurants']:
                p = doc.add_paragraph(style='List Bullet')
                if isinstance(rest, dict):
                    text = f"{rest.get('name', '')} – {rest.get('cuisine', '')}"
                    if rest.get('capacity'):
                        text += f" ({rest['capacity']})"
                    if rest.get('private_room'):
                        text += f", Private Room: {rest['private_room']}"
                else:
                    text = str(rest)
                p.add_run(text)
        
        if fnb.get('group_menus'):
            doc.add_heading('Group Menus', level=2)
            for menu in fnb['group_menus']:
                p = doc.add_paragraph(style='List Bullet')
                if isinstance(menu, dict):
                    text = f"{menu.get('type', '')}: {menu.get('description', '')}"
                    if menu.get('duration'):
                        text += f" ({menu['duration']})"
                else:
                    text = str(menu)
                p.add_run(text)
        
        if fnb.get('coffee_breaks'):
            doc.add_paragraph(f"Coffee Breaks: {fnb['coffee_breaks']}")
        if fnb.get('working_lunch'):
            doc.add_paragraph(f"Working Lunch: {fnb['working_lunch']}")
        if fnb.get('dinner_options'):
            doc.add_paragraph(f"Dinner Options: {fnb['dinner_options']}")

    # Transfers
    if solution.transfers:
        doc.add_heading('Transfers', level=1)
        tr = solution.transfers
        if tr.get('availability'):
            doc.add_paragraph(f"Availability: {tr['availability']}")
        if tr.get('note'):
            doc.add_paragraph(f"Note: {tr['note']}")

    # Payment Terms
    if solution.payment_terms:
        doc.add_heading('Payment Terms', level=1)
        pt = solution.payment_terms
        
        if pt.get('schedule'):
            doc.add_heading('Payment Schedule', level=2)
            for term in pt['schedule']:
                if isinstance(term, dict):
                    milestone = term.get('milestone', '')
                    amount = term.get('amount', '')
                    p = doc.add_paragraph(style='List Bullet')
                    p.add_run(f"{milestone}: {amount}")
        
        if pt.get('final_payment_deadline'):
            doc.add_paragraph(f"Final Payment Deadline: {pt['final_payment_deadline']}")
        if pt.get('currency_note'):
            doc.add_paragraph(f"Currency: {pt['currency_note']}")

    # Cancellation and Attrition
    if solution.cancellation_and_attrition:
        doc.add_heading('Cancellation & Attrition Policy', level=1)
        ca = solution.cancellation_and_attrition
        
        if ca.get('cancellation_policy'):
            doc.add_heading('Cancellation Policy', level=2)
            for policy in ca['cancellation_policy']:
                p = doc.add_paragraph(style='List Bullet')
                p.add_run(str(policy))
        
        if ca.get('attrition_policy'):
            doc.add_heading('Attrition Policy', level=2)
            for policy in ca['attrition_policy']:
                p = doc.add_paragraph(style='List Bullet')
                p.add_run(str(policy))

    # Billing Instructions
    if solution.billing_instructions:
        doc.add_heading('Billing Instructions', level=1)
        bi = solution.billing_instructions
        
        if bi.get('master_bill_items'):
            doc.add_paragraph('Master Bill Includes:')
            for item in bi['master_bill_items']:
                p = doc.add_paragraph(style='List Bullet')
                p.add_run(str(item))
        
        if bi.get('guest_pays'):
            doc.add_paragraph('Guest Pays Individually:')
            for item in bi['guest_pays']:
                p = doc.add_paragraph(style='List Bullet')
                p.add_run(str(item))
        
        if bi.get('tax_information'):
            doc.add_paragraph(f"Tax Information: {bi['tax_information']}")

    # Legal Clauses
    if solution.legal_clauses:
        doc.add_heading('Legal Clauses', level=1)
        lc = solution.legal_clauses
        
        if lc.get('force_majeure'):
            doc.add_heading('Force Majeure', level=2)
            doc.add_paragraph(lc['force_majeure'])
        
        if lc.get('liability_clause'):
            doc.add_heading('Liability', level=2)
            doc.add_paragraph(lc['liability_clause'])
        
        if lc.get('jurisdiction'):
            doc.add_heading('Jurisdiction', level=2)
            doc.add_paragraph(lc['jurisdiction'])
        
        if lc.get('contract_validity'):
            doc.add_heading('Contract Validity', level=2)
            doc.add_paragraph(lc['contract_validity'])

    # Signatures
    doc.add_page_break()
    doc.add_heading('Acceptance & Signatures', level=1)
    sig = solution.signatures
    
    doc.add_paragraph('\n')
    doc.add_paragraph('For MIIRO Hotels:')
    doc.add_paragraph('_' * 50)
    doc.add_paragraph(f"Name: {sig.get('hotel_representative', 'Hotel Sales Representative')}")
    doc.add_paragraph('Signature: _________________________    Date: ____________')
    
    doc.add_paragraph('\n\n')
    doc.add_paragraph('For Client:')
    doc.add_paragraph('_' * 50)
    doc.add_paragraph(f"Name: {sig.get('client_representative', 'Client Representative')}")
    doc.add_paragraph('Signature: _________________________    Date: ____________')

    # Save document
    temp_dir = tempfile.gettempdir()
    doc_path = os.path.join(temp_dir, f'MIIRO_hotel_proposal_{datetime.now().strftime("%Y%m%d_%H%M%S")}.docx')
    doc.save(doc_path)
    return doc_path

# API Endpoints
@app.post("/api/generate-solution", response_model=SolutionResponse)
async def generate_solution(file: UploadFile = File(...), method: str = "knowledgeBase", knowledge_base: Optional[str] = None):
    """Generate solution from uploaded RFP document"""
    safe_print(f"[INFO] generate-solution called: method={method}, knowledge_base={knowledge_base}")
    
    # Validate file type (PDF and DOCX only)
    allowed_types = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {file.content_type}. Only PDF and DOCX are supported.")
    
    # Create temporary file
    temp_dir = tempfile.gettempdir()
    temp_file_path = os.path.join(temp_dir, file.filename)
    
    try:
        # Save uploaded file while enforcing size limit
        with open(temp_file_path, "wb") as buffer:
            total_written = 0
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total_written += len(chunk)
                if total_written > MAX_FILE_SIZE_BYTES:
                    raise HTTPException(status_code=400, detail=f"File too large. Max size is {MAX_FILE_SIZE_MB}MB.")
                buffer.write(chunk)
        await file.close()

        # Double-check file size on disk
        if os.path.getsize(temp_file_path) == 0:
            raise HTTPException(status_code=400, detail="Uploaded file is empty.")
        
        # Extract text based on file type
        if file.content_type == 'application/pdf':
            rfp_text = extract_text_from_pdf(temp_file_path)
        elif file.content_type == 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
            rfp_text = extract_text_from_docx(temp_file_path)
        else:
            raise HTTPException(status_code=400, detail=f"Unsupported file type: {file.content_type}")
        
        if not rfp_text.strip():
            raise HTTPException(status_code=400, detail="No text content found in the document")
        
        # Generate hotel proposal
        solution, retrieval_info = await analyze_rfp_with_groq(
            rfp_text, 
            proposal_type="hotel_mice",
            use_rag=(method != "llmOnly"),
            knowledge_base=knowledge_base
        )
        
        return SolutionResponse(solution=solution, retrieval_info=retrieval_info)
    
    except HTTPException:
        raise
    except Exception as e:
        safe_print(f"[FATAL ERROR] in /api/generate-solution: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error processing document: {str(e)}")
    finally:
        # Cleanup temporary file
        if os.path.exists(temp_file_path):
            try:
                os.remove(temp_file_path)
            except Exception:
                pass

@app.post("/api/generate-solution-text", response_model=SolutionResponse)
async def generate_solution_text(body: GenerateTextBody):
    """Generate solution directly from a raw problem statement / use case text."""
    rfp_text = (body.text or "").strip()
    if not rfp_text:
        raise HTTPException(status_code=400, detail="Text is required")
    
    try:
        safe_print(f"[INFO] generate-solution-text called: method={body.method}, knowledge_base={body.knowledge_base}")
        
        # Generate hotel proposal directly
        solution, retrieval_info = await analyze_rfp_with_groq(
            rfp_text,
            proposal_type="hotel_mice",
            use_rag=(body.method != "llmOnly"),
            knowledge_base=body.knowledge_base
        )
        
        return SolutionResponse(solution=solution, retrieval_info=retrieval_info)
        
    except Exception as e:
        safe_print(f"[FATAL ERROR] in /api/generate-solution-text: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error generating from text: {str(e)}")

@app.post("/api/solutions")
async def save_solution(solution: GeneratedSolution, x_user_email: Optional[str] = Header(None), db: Session = Depends(get_db)):
    """Save a generated solution to the database and filesystem"""
    try:
        # Validate solution has required fields
        if not solution.title:
            raise HTTPException(status_code=400, detail="Invalid solution: missing title")
        
        # Create Word document and save to generated_solutions folder
        solutions_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'generated_solutions')
        if not os.path.exists(solutions_dir):
            os.makedirs(solutions_dir)
            
        file_name = f"{solution.title.replace(' ', '_')}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.docx"
        doc_path = os.path.join(solutions_dir, file_name)
        
        # Create the document
        doc = create_word_document(solution)
        shutil.move(doc, doc_path)
        
        # Save to database
        solution_record = DBSolution(
            title=solution.title,
            file_path=doc_path,
            user_id=(x_user_email or "anonymous")
        )
        db.add(solution_record)
        db.commit()
        db.refresh(solution_record)
        
        safe_print(f"[SUCCESS] Saved solution: {solution.title} (ID: {solution_record.id})")
        return {"id": solution_record.id}
        
    except Exception as e:
        safe_print(f"[ERROR] Failed to save solution: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error saving solution: {str(e)}")

@app.post("/api/download-solution")
async def download_solution(solution: GeneratedSolution):
    """Download generated hotel proposal as Word document"""
    
    try:
        # Validate solution
        if not solution.title:
            raise HTTPException(status_code=400, detail="Invalid solution data")
        
        # Create Word document
        doc_path = create_word_document(solution)
        
        # Always use hotel filename
        filename = "MIIRO_hotel_group_proposal.docx"
        
        # Return file response
        return FileResponse(
            doc_path,
            media_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            filename=filename,
            headers={"Content-Disposition": f"attachment; filename={filename}"}
        )
        
    except Exception as e:
        safe_print(f"[ERROR] Failed to create download document: {e}")
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Error creating document: {str(e)}")

@app.get("/api/logo")
async def get_company_logo():
    """Serve the company logo image for frontend preview."""
    logo_path = _get_logo_path()
    if not os.path.exists(logo_path):
        raise HTTPException(status_code=404, detail="Logo not found")
    return FileResponse(logo_path, media_type='image/png', filename='AIONOS_logo.png')

@app.get("/api/solutions")
async def get_solutions(x_user_email: Optional[str] = Header(None), db: Session = Depends(get_db)):
    """Get list of generated solutions visible to the requester."""
    requester = (x_user_email or "").strip()
    if not requester:
        solutions = []
    else:
        if requester.lower() == "manager@gmail.com":
            solutions = (
                db.query(DBSolution)
                .filter(DBSolution.user_id.in_(["Manager@gmail.com", "Admin@gmail.com"]))
                .order_by(DBSolution.generated_date.desc())
                .all()
            )
        else:
            solutions = (
                db.query(DBSolution)
                .filter(DBSolution.user_id == requester)
                .order_by(DBSolution.generated_date.desc())
                .all()
            )
    return [
        {
            "id": solution.id,
            "title": solution.title,
            "generated_date": solution.generated_date.isoformat(),
            "file_path": solution.file_path
        }
        for solution in solutions
    ]
 
@app.get("/api/solutions/{solution_id}")
async def get_solution(solution_id: int, x_user_email: Optional[str] = Header(None), db: Session = Depends(get_db)):
    """Get a specific solution by ID if requester has access."""
    solution = db.query(DBSolution).filter(DBSolution.id == solution_id).first()
    if not solution:
        raise HTTPException(status_code=404, detail="Solution not found")
    requester = (x_user_email or "").strip()
    if not requester:
        raise HTTPException(status_code=403, detail="Unauthorized")
    
    allowed = False
    if requester.lower() == "manager@gmail.com":
        allowed = solution.user_id in ("Manager@gmail.com", "Admin@gmail.com")
    else:
        allowed = solution.user_id == requester
    if not allowed:
        raise HTTPException(status_code=403, detail="Forbidden")
   
    file_path = solution.file_path
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Solution file not found")
   
    return FileResponse(
        file_path,
        media_type='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        filename=f'{solution.title}.docx'
    )

@app.post("/api/chat")
async def chat_with_groq(request: Request):
    """Chatbot Agent for hotel proposal questions using Groq LLM."""
    try:
        data = await request.json()
        message = (data.get("message") or "").strip()
        solution_title = data.get("solution_title")
        solution_content = data.get("solution_content")

        if not message:
            return {"response":"Please enter a message.","action": None}
        
        # Check if solution content is available
        has_solution_content = bool(solution_content)
        
        if not has_solution_content:
            greeting_keywords = ["hi", "hello", "hey", "greetings", "how are you", "what can you do"]
            if not any(kw in message.lower() for kw in greeting_keywords):
                return {
                    "response": "I can only answer questions about your generated MIIRO hotel proposal. Please upload an RFP and generate a solution first, then ask me about its content.",
                    "action": None
                }
        
        # Parse solution content
        solution_context = ""
        if solution_content:
            try:
                if isinstance(solution_content, str):
                    solution_data = json.loads(solution_content)
                else:
                    solution_data = solution_content
                
                # Extract key information from new MIIRO schema
                ggi = solution_data.get('general_group_information', {})
                acc = solution_data.get('accommodation', {})
                med = solution_data.get('meeting_and_event_details', {})
                fnb = solution_data.get('food_and_beverage', {})
                pt = solution_data.get('payment_terms', {})
                ca = solution_data.get('cancellation_and_attrition', {})
                
                solution_context = f"""
MIIRO Hotels Proposal Summary
============================
Title: {solution_data.get('title', solution_title or 'N/A')}
Date: {solution_data.get('date', 'N/A')}

Group Information:
- Client: {ggi.get('client_name', 'N/A')}
- Agency: {ggi.get('agency_name', 'N/A')}
- Group Type: {ggi.get('group_type', 'N/A')}
- Purpose: {ggi.get('purpose_of_stay', 'N/A')}
- Dates: {ggi.get('stay_dates', 'N/A')}
- Number of Guests: {ggi.get('pax', 'N/A')}
- Rooms Required: {ggi.get('rooms_required', 'N/A')}

Accommodation:
- Room Block: {acc.get('room_block_summary', 'N/A')[:100]}...
- Room Types: {len(acc.get('room_types', []))} types available
- Inclusions: {len(acc.get('room_inclusions', []))} items included
- Check-in: {acc.get('checkin_checkout_policy', {}).get('standard_checkin', 'N/A')}
- Check-out: {acc.get('checkin_checkout_policy', {}).get('standard_checkout', 'N/A')}

Meeting & Events:
- Summary: {med.get('summary', 'N/A')[:100]}...
- Venues: {len(med.get('venues', []))} available

Food & Beverage:
- Summary: {fnb.get('summary', 'N/A')[:100]}...
- Restaurants: {len(fnb.get('restaurants', []))} options
- Group Menus: {len(fnb.get('group_menus', []))} menus
- Coffee Breaks: {fnb.get('coffee_breaks', 'N/A')}
- Working Lunch: {fnb.get('working_lunch', 'N/A')}
- Dinner Options: {fnb.get('dinner_options', 'N/A')}

Payment Terms:
- Schedule: {len(pt.get('schedule', []))} payment milestones
- Final Deadline: {pt.get('final_payment_deadline', 'N/A')}
- Currency: {pt.get('currency_note', 'N/A')}

Cancellation & Attrition:
- Cancellation Terms: {len(ca.get('cancellation_policy', []))} terms
- Attrition Terms: {len(ca.get('attrition_policy', []))} terms
"""
            except Exception as e:
                safe_print(f"[WARN] Failed to parse solution content: {e}")
                solution_context = f"Solution Content: {str(solution_content)[:500]}"
        else:
            solution_context = "No solution content available."
                
        prompt = f"""
You are a friendly AI assistant for MIIRO Hotels proposals.
Answer questions about the hotel proposal based ONLY on the context below.

RULES:
1. Answer based ONLY on the proposal content provided
2. If info is missing, say "This information is not available in the proposal"
3. Be helpful and concise
4. Focus on hotel/MICE proposal details
5. Format lists with one item per line

Proposal Content:
{solution_context}

User Question: {message}

Provide a helpful answer based on the proposal content.
"""
        response = groq_client.chat.completions.create(
            model=GROQ_MODEL,
            messages=[
                {"role": "system", "content": "You are a helpful assistant for MIIRO Hotels proposals. Answer questions accurately based on the provided content."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.4,
            max_tokens=500
        )
        answer = response.choices[0].message.content.strip()
        return {"response": answer, "action": None}
        
    except Exception as e:
        safe_print(f"[ERROR] Chat API Error: {str(e)}")
        import traceback
        traceback.print_exc()
        return {"response": "Sorry, something went wrong while generating a reply.", "action": None}

@app.post("/api/tender-chat")
async def chat_with_tenders(request: Request):
    """Tender-specific Chatbot Agent using Groq LLM."""
    try:
        data = await request.json()
        message = (data.get("message") or "").strip()
        tender_data = data.get("tender_data", [])

        if not message:
            return {"response": "Please enter a message.", "action": None}
        
        if not tender_data:
            try:
                safe_print("[INFO] Fetching fresh tender data...")
                from scraper_service import fetch_all_sources
                fresh_data = fetch_all_sources(limit_per_source=50, ttlh_only=True, max_pages=1) or {}
                tender_data = []
                for source_name, source_tenders in fresh_data.items():
                    for tender in source_tenders:
                        tender_data.append({
                            "source": source_name,
                            "tender_id": tender.get("tender_id"),
                            "title": tender.get("title"),
                            "organization": tender.get("organization"),
                            "sector": tender.get("sector"),
                            "deadline": tender.get("deadline"),
                            "value": tender.get("value"),
                            "url": tender.get("url"),
                            "description": tender.get("description", "")
                        })
                safe_print(f"[INFO] Total tender data prepared: {len(tender_data)} tenders")
            except Exception as e:
                safe_print(f"[ERROR] Failed to fetch tender data: {e}")
                tender_data = []

        tender_context = ""
        if tender_data:
            tender_context = f"Current Tender Data ({len(tender_data)} tenders):\n"
            for i, tender in enumerate(tender_data[:20], 1):
                tender_context += f"""
{i}. Tender ID: {tender.get('tender_id', 'N/A')}
   Title: {tender.get('title', 'N/A')}
   Organization: {tender.get('organization', 'N/A')}
   Sector: {tender.get('sector', 'N/A')}
   Deadline: {tender.get('deadline', 'N/A')}
   Value: {tender.get('value', 'N/A')}
   Source: {tender.get('source', 'N/A')}
"""
        else:
            tender_context = "No tender data available."

        prompt = f"""
You are a helpful AI assistant for tender management. Answer questions about tenders based on the data below.

{tender_context}

User Question: {message}

Instructions:
- Answer questions about specific tenders by referencing details
- Help find tenders by sector, organization, deadline, or value
- Be helpful and specific
- If info is missing, say so clearly
"""

        response = groq_client.chat.completions.create(
            model=GROQ_MODEL,
            messages=[
                {"role": "system", "content": "You are a helpful assistant for tender management. Answer questions about tenders accurately."},
                {"role": "user", "content": prompt}
            ],
            temperature=0.3,
            max_tokens=500
        )
        answer = response.choices[0].message.content.strip()
        return {"response": answer, "action": None}
        
    except Exception as e:
        safe_print(f"[ERROR] Tender Chat API Error: {str(e)}")
        return {"response": "Sorry, something went wrong. Please try again.", "action": None}
    
@app.get("/api/health")
async def health_check():
    """Health check endpoint"""
    return {"status": "healthy", "timestamp": datetime.now().isoformat()}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)