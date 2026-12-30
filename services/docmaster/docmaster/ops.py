"""Everything DocMaster can do to a file. The AI may only choose from this list, and each choice is validated here.

One class per action: the docstring is what the AI reads, the fields are its arguments, `agent` is the specialist that
owns it and `on` the working formats it accepts.
"""
from typing import ClassVar, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .errors import DocError

Color = str
Rows = list[list[str]]


class Op(BaseModel):
    model_config = ConfigDict(extra="forbid", coerce_numbers_to_str=True)
    agent: ClassVar[str] = ""
    on: ClassVar[tuple[str, ...]] = ()
    creates: ClassVar[bool] = False


class replace_text(Op):
    """Replaces every occurrence of a text, everywhere in the file, headers and footers included. Best for names, dates and wording."""
    agent = "editor"
    on = ("docx", "xlsx", "pptx", "pdf")
    find: str = Field(min_length=1)
    new: str
    match_case: bool = True
    whole_word: bool = False


class rewrite(Op):
    """Rewrites or translates all text while keeping layout, tables and numbers. Use this for whole-document wording work instead of many set_text steps. mode: grammar | professional | translate | custom. language: en, ar, ur or hi (needed for translate)."""
    agent = "language"
    on = ("docx", "xlsx", "pptx")
    mode: Literal["grammar", "professional", "translate", "custom"]
    language: Literal["en", "ar", "ur", "hi"] | None = None
    instruction: str = ""


class set_text(Op):
    """Gives one paragraph (p-id) new text in its existing look."""
    agent = "word"
    on = ("docx",)
    target: str
    text: str


class insert_paragraph(Op):
    """Adds a paragraph after a block id, or after "start". style: null copies the paragraph above; otherwise a Word style such as "Heading 1", "Normal", "List Bullet"."""
    agent = "word"
    on = ("docx",)
    after: str
    text: str
    style: str | None = None


class delete_blocks(Op):
    """Removes paragraphs or tables by id."""
    agent = "word"
    on = ("docx",)
    targets: list[str] = Field(min_length=1)


class Cell(BaseModel):
    model_config = ConfigDict(extra="forbid", coerce_numbers_to_str=True)
    row: int
    col: int
    text: str


class set_table_cells(Op):
    """Changes cells of a Word table. Rows and columns count from 0, the header row is 0."""
    agent = "word"
    on = ("docx",)
    table: str
    cells: list[Cell] = Field(min_length=1)


class add_table_rows(Op):
    """Adds rows to a Word table after a row number, in the look of that row."""
    agent = "word"
    on = ("docx",)
    table: str
    after_row: int
    rows: Rows = Field(min_length=1)


class delete_table_rows(Op):
    """Removes rows from a Word table."""
    agent = "word"
    on = ("docx",)
    table: str
    rows: list[int] = Field(min_length=1)


class insert_table(Op):
    """Adds a new styled table after a block id. The first row is the header."""
    agent = "word"
    on = ("docx",)
    after: str
    rows: Rows = Field(min_length=1)
    header_color: Color | None = None


class recalculate_table(Op):
    """Works out an invoice or quotation table in a Word file: line amounts, subtotal, discount, VAT and total. NEVER work these out yourself. Row and column numbers are those after your earlier steps. first_row and last_row are the item rows. If the totals are in another table, give its id as summary_table; the *_row numbers then refer to it. Leave a *_row null when the document has no such row: with a vat_rate or discount, the missing row is added."""
    agent = "finance"
    on = ("docx",)
    table: str
    qty_col: int
    price_col: int
    amount_col: int
    first_row: int
    last_row: int
    summary_table: str | None = None
    subtotal_row: int | None = None
    discount_row: int | None = None
    vat_row: int | None = None
    total_row: int | None = None
    vat_rate: str | None = None
    discount_percent: str | None = None
    discount_amount: str | None = None
    currency: str | None = None


class format_text(Op):
    """Changes the look of text. targets: "all", "headings", "body", or p-ids and t-ids. color is a hex code. align: left, right, center, justify."""
    agent = "word"
    on = ("docx",)
    targets: list[str] = Field(min_length=1)
    font: str | None = None
    size: float | None = Field(default=None, ge=6, le=72)
    color: Color | None = None
    bold: bool | None = None
    italic: bool | None = None
    align: Literal["left", "right", "center", "justify"] | None = None


class restyle_table(Op):
    """Gives a Word table a clean professional look with a coloured header."""
    agent = "word"
    on = ("docx",)
    table: str
    header_color: Color | None = None
    banded: bool = True
    grid: bool = False


class page_setup(Op):
    """Page orientation, size (a4, letter, a3, a5), margins in cm and an optional page border colour ("" removes it)."""
    agent = "word"
    on = ("docx",)
    orientation: Literal["portrait", "landscape"] | None = None
    size: Literal["a4", "letter", "a3", "a5"] | None = None
    margins_cm: float | None = Field(default=None, ge=0.5, le=6)
    border: Color | None = None


class header_footer(Op):
    """Header text, footer text and page numbers."""
    agent = "word"
    on = ("docx", "pdf")
    header: str | None = None
    footer: str | None = None
    page_numbers: bool = False


class add_logo(Op):
    """Puts the company's saved logo at the top of the first page. Only when the company details say a logo is saved."""
    agent = "word"
    on = ("docx", "pdf")
    width_cm: float = Field(default=4, ge=1, le=12)
    align: Literal["left", "center", "right"] = "left"


class set_cells(Op):
    """Writes Excel cells, for example {"B4": "12", "D4": "=B4*C4"}. Use formulas for anything calculated."""
    agent = "excel"
    on = ("xlsx",)
    sheet: str | None = None
    cells: dict[str, str] = Field(min_length=1)


class add_sheet_rows(Op):
    """Inserts Excel rows after a row number (counting from 1). Formulas below move and sums grow by themselves."""
    agent = "excel"
    on = ("xlsx",)
    sheet: str | None = None
    after_row: int = Field(ge=1)
    rows: Rows = Field(min_length=1)


class delete_sheet_rows(Op):
    """Removes Excel rows by number."""
    agent = "excel"
    on = ("xlsx",)
    sheet: str | None = None
    rows: list[int] = Field(min_length=1)


class add_sheet(Op):
    """Adds a sheet with data. The first row is the header. Cells may hold formulas."""
    agent = "excel"
    on = ("xlsx",)
    name: str
    rows: Rows = Field(min_length=1)


class format_cells(Op):
    """Formats an Excel range such as "A1:F1". number_format is an Excel code such as "#,##0.00"."""
    agent = "excel"
    on = ("xlsx",)
    sheet: str | None = None
    range: str
    bold: bool | None = None
    color: Color | None = None
    fill: Color | None = None
    number_format: str | None = None
    align: Literal["left", "right", "center"] | None = None
    size: float | None = None


class remove_duplicates(Op):
    """Removes repeated rows from an Excel sheet and keeps the first. columns are letters to compare, empty means all."""
    agent = "excel"
    on = ("xlsx",)
    sheet: str | None = None
    header_row: int = 1
    columns: list[str] = []


class sort_rows(Op):
    """Sorts the rows under a header row by one column letter."""
    agent = "excel"
    on = ("xlsx",)
    sheet: str | None = None
    header_row: int = 1
    column: str
    descending: bool = False


class add_sheet_chart(Op):
    """Adds a bar, line or pie chart to an Excel sheet. labels and values are ranges that both include the header cell."""
    agent = "excel"
    on = ("xlsx",)
    sheet: str | None = None
    kind: Literal["bar", "line", "pie"] = "bar"
    title: str
    labels: str
    values: str
    place_at: str = "H2"


class set_slide_text(Op):
    """Replaces the text of one item on a slide, one entry per line."""
    agent = "presentation"
    on = ("pptx",)
    target: str
    lines: list[str]


class set_slide_table_cells(Op):
    """Changes cells of a table on a slide."""
    agent = "presentation"
    on = ("pptx",)
    target: str
    cells: list[Cell] = Field(min_length=1)


class Series(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str
    values: list[float]


class Chart(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["bar", "line", "pie"] = "bar"
    labels: list[str]
    series: list[Series] = Field(min_length=1)


class Slide(BaseModel):
    model_config = ConfigDict(extra="forbid", coerce_numbers_to_str=True)
    title: str
    bullets: list[str] = []
    table: Rows | None = None
    chart: Chart | None = None
    notes: str = ""


class add_slide(Op):
    """Adds a slide after a slide id, "start", or null for the end."""
    agent = "presentation"
    on = ("pptx",)
    after: str | None = None
    slide: Slide


class delete_slides(Op):
    """Removes slides by id."""
    agent = "presentation"
    on = ("pptx",)
    slides: list[str] = Field(min_length=1)


class reorder_slides(Op):
    """Puts all slides in a new order, listing every slide id once."""
    agent = "presentation"
    on = ("pptx",)
    order: list[str]


class format_slides(Op):
    """Changes fonts and colours on slides. slides: ["all"] or slide ids."""
    agent = "presentation"
    on = ("pptx",)
    slides: list[str] = Field(min_length=1)
    font: str | None = None
    size: float | None = None
    color: Color | None = None
    title_color: Color | None = None
    bold: bool | None = None


class select_pages(Op):
    """Keeps only these PDF pages, in this order (from 1). Use it to extract, delete or reorder pages."""
    agent = "pdf"
    on = ("pdf",)
    pages: list[int] = Field(min_length=1)


class rotate_pages(Op):
    """Turns PDF pages by 90, 180 or 270 degrees. Empty pages means all."""
    agent = "pdf"
    on = ("pdf",)
    pages: list[int] = []
    degrees: Literal[90, 180, 270]


class watermark(Op):
    """Writes a light diagonal text over every PDF page. Convert a Word file to PDF first."""
    agent = "pdf"
    on = ("pdf",)
    text: str


class convert(Op):
    """Turns a file into another format: docx, xlsx, pptx, pdf, odt, ods, odp, rtf, txt, md or csv, where that is possible. PDF to Word rebuilds the text and tables, the exact layout is not kept."""
    agent = "delivery"
    on = ("docx", "xlsx", "pptx", "pdf", "image")
    to: str


class merge_files(Op):
    """Joins several Word files into one Word file, or several PDFs, pictures and other files into one PDF, in the order given. Set file to null and give the result an id in new_file."""
    agent = "pdf"
    creates = True
    files: list[str] = Field(min_length=2)
    new_file: str
    name: str
    to: Literal["docx", "pdf"]


class extract_tables(Op):
    """Collects the tables of one or more files into a new Excel workbook. Set file to null."""
    agent = "excel"
    creates = True
    files: list[str] = Field(min_length=1)
    new_file: str
    name: str


class Block(BaseModel):
    model_config = ConfigDict(extra="forbid", coerce_numbers_to_str=True)
    type: Literal["heading", "paragraph", "bullets", "numbered", "table", "fields", "note", "signature", "page_break", "divider"]
    text: str = ""
    level: int | None = None
    items: list[str | list[str]] = []
    rows: Rows = []
    align: Literal["left", "right", "center", "justify"] | None = None


class create_document(Op):
    """Writes a new Word document from blocks: heading (level 1-3), paragraph (**bold** allowed), bullets, numbered, table (first row is the header), fields (items are [label, value] pairs), note, signature (items are names), page_break, divider. The company's letterhead is added when company details are saved. Set file to null."""
    agent = "word"
    creates = True
    new_file: str
    name: str
    title: str
    subtitle: str = ""
    blocks: list[Block] = Field(min_length=1)
    footer: str | None = None
    orientation: Literal["portrait", "landscape"] = "portrait"
    letterhead: bool = True


class Party(BaseModel):
    model_config = ConfigDict(extra="forbid", coerce_numbers_to_str=True)
    name: str | None = None
    address: str | None = None
    phone: str | None = None
    email: str | None = None
    tax_number: str | None = None


class Item(BaseModel):
    model_config = ConfigDict(extra="forbid", coerce_numbers_to_str=True)
    description: str
    quantity: str
    unit_price: str = "0"
    unit: str | None = None
    discount_percent: str | None = None


class create_invoice(Op):
    """Makes a new invoice, quotation, purchase order, receipt or delivery note. All amounts are worked out by the system. Leave number, date or customer details null when the user did not give them: they are marked to be completed. NEVER make them up. If a price is unknown, ask instead. Set file to null."""
    agent = "finance"
    creates = True
    new_file: str
    name: str
    kind: Literal["invoice", "quotation", "purchase_order", "receipt", "delivery_note"]
    language: Literal["en", "ar"] = "en"
    number: str | None = None
    date: str | None = None
    due_date: str | None = None
    valid_until: str | None = None
    reference: str | None = None
    currency: str | None = None
    customer: Party = Party()
    items: list[Item] = Field(min_length=1)
    discount_percent: str | None = None
    discount_amount: str | None = None
    vat_rate: str | None = None
    notes: str | None = None
    terms: str | None = None


class Sheet(BaseModel):
    model_config = ConfigDict(extra="forbid", coerce_numbers_to_str=True)
    name: str
    rows: Rows = Field(min_length=1)
    total_columns: list[str] = []


class create_workbook(Op):
    """Makes a new Excel workbook. The first row of each sheet is the header. Use formulas for calculations, and total_columns (letters) for a total row. Set file to null."""
    agent = "excel"
    creates = True
    new_file: str
    name: str
    sheets: list[Sheet] = Field(min_length=1)


class create_presentation(Op):
    """Makes a new PowerPoint presentation with a title slide and content slides. Chart values must come from the user's data. Set file to null."""
    agent = "presentation"
    creates = True
    new_file: str
    name: str
    title: str
    subtitle: str = ""
    slides: list[Slide] = Field(min_length=1)


OPS: dict[str, type[Op]] = {c.__name__: c for c in Op.__subclasses__()}


def _type(schema: dict, defs: dict) -> str:
    if "$ref" in schema:
        d = defs[schema["$ref"].split("/")[-1]]
        req = set(d.get("required", []))
        return "{" + ", ".join(f"{k}{'' if k in req else '?'}: {_type(v, defs)}" for k, v in d["properties"].items()) + "}"
    if "anyOf" in schema:
        return "|".join(_type(s, defs) for s in schema["anyOf"])
    if "enum" in schema:
        return "|".join(map(str, schema["enum"]))
    if "const" in schema:
        return str(schema["const"])
    if schema.get("type") == "array":
        return f"[{_type(schema.get('items', {}), defs)}]"
    if schema.get("type") == "object" and "additionalProperties" in schema:
        return "{cell: string}"
    return schema.get("type", "any")


def catalogue() -> str:
    """The list of actions, written for the AI."""
    out = []
    for name, c in OPS.items():
        s = c.model_json_schema()
        req = set(s.get("required", []))
        args = ", ".join(f"{k}{'' if k in req else '?'}: {_type(v, s.get('$defs', {}))}" for k, v in s.get("properties", {}).items())
        out.append(f"- {name}({args}) [{'creates a file' if c.creates else 'on ' + ', '.join(c.on)}]\n  {c.__doc__}")
    return "\n".join(out)


def parse(op: str, args: dict) -> Op:
    if op not in OPS:
        raise DocError("bad_step", f"“{op}” is not something DocMaster can do.")
    try:
        return OPS[op].model_validate(args)
    except ValidationError as e:
        first = e.errors()[0]
        raise DocError("bad_step", f"{op}: {'.'.join(map(str, first['loc']))}: {first['msg']}") from e
