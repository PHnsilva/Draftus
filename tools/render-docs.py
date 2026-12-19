"""Gerar PDFs de documentação com ReportLab; não faz parte do runtime do produto."""
from pathlib import Path
from html import escape
from datetime import date
import argparse
import re
import textwrap
from reportlab.platypus import SimpleDocTemplate, Paragraph, Image, Preformatted, Table, TableStyle
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader

root = Path(__file__).resolve().parents[1]
styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='BodyPT', fontName='Helvetica', fontSize=10, leading=14, spaceAfter=7))
styles['Heading1'].fontSize = 19
styles['Heading1'].keepWithNext = True
styles['Heading2'].fontSize = 13
styles['Heading2'].keepWithNext = True
styles['Code'].fontSize = 7
styles['Code'].leading = 10

def paragraph(text):
    text = re.sub(r'\[([^\]]+)\]\(([^)]+)\)', r'\1 (\2)', text)
    return Paragraph(escape(text).replace('**', '').replace('`', ''), styles['BodyPT'])

def build(sources, output, include_diagram=True, document_date=None):
    document_date = document_date or date.today().strftime('%d/%m/%Y')
    flow, buffer, code, table = [], [], None, []
    def flush_table():
        if not table:
            return
        cols = len(table[0])
        cell_style = ParagraphStyle('TableCell', parent=styles['BodyPT'], fontSize=8, leading=11, spaceAfter=0)
        cells = [[Paragraph(escape(c.strip()).replace('`', '').replace('**', ''), cell_style) for c in row] for row in table]
        widths = [140, 371] if cols == 2 else [511/cols]*cols
        rendered = Table(cells, colWidths=widths, repeatRows=1, hAlign='LEFT')
        rendered.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),colors.HexColor('#e9eff5')),('VALIGN',(0,0),(-1,-1),'TOP'),('GRID',(0,0),(-1,-1),0.4,colors.HexColor('#c4cfda')),('LEFTPADDING',(0,0),(-1,-1),6),('RIGHTPADDING',(0,0),(-1,-1),6),('TOPPADDING',(0,0),(-1,-1),5),('BOTTOMPADDING',(0,0),(-1,-1),5)]))
        flow.append(rendered)
        table.clear()
    def flush():
        if buffer:
            flow.append(paragraph(' '.join(buffer)))
            buffer.clear()
    for source in sources:
        for line in (root/source).read_text(encoding='utf-8').splitlines():
            if line.startswith('|') and code is None:
                flush()
                if not re.match(r'^\|[\s|:-]+\|$', line):
                    table.append(line.strip('|').split('|'))
                continue
            flush_table()
            if line.startswith('```'):
                flush()
                if code is None:
                    code = []
                else:
                    wrapped = '\n'.join('\n'.join(textwrap.wrap(l, width=108, subsequent_indent='  ', break_long_words=False, break_on_hyphens=False)) for l in code)
                    flow.append(Preformatted(wrapped, styles['Code']))
                    code = None
            elif code is not None:
                code.append(line)
            elif line.startswith('!['):
                flush()
            elif line.startswith('# '):
                flush()
                flow.append(Paragraph(escape(line[2:]), styles['Heading1']))
            elif line.startswith('## '):
                flush()
                flow.append(Paragraph(escape(line[3:]), styles['Heading2']))
            elif not line.strip():
                flush()
            elif line.startswith('- ') or line.startswith('|') or re.match(r'^\d+\. ', line):
                flush()
                if not re.match(r'^\|[\s|:-]+\|$', line):
                    buffer.append(line.strip('|').replace(' | ', ': ') if line.startswith('|') else line)
                    flush()
            else:
                buffer.append(line)
        flush()
        flush_table()
    if include_diagram:
        flow.append(Paragraph('Arquitetura atual', styles['Heading2']))
        diagram = root/'docs/diagramas/proposta.png'
        width, height = ImageReader(str(diagram)).getSize()
        flow.append(Image(str(diagram), width=510, height=510*height/width))
        flow.append(paragraph('Abra o PNG original em docs/diagramas/proposta.png para ampliar os detalhes.'))
    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont('Helvetica', 8)
        canvas.drawString(42, 24, f'Draftus | {document_date} | MVP em validação')
        canvas.drawRightString(A4[0]-42, 24, str(doc.page))
        canvas.restoreState()
    SimpleDocTemplate(str(root/output), pagesize=A4, rightMargin=42, leftMargin=42,
                      topMargin=38, bottomMargin=42, title='Draftus - MVP', author='PHnsilva').build(flow, onFirstPage=footer, onLaterPages=footer)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Gerar PDFs de documentação.')
    parser.add_argument('documents', nargs='*', choices=['escopo', 'manual', 'comparacao', 'matriz', 'catalogo'])
    args = parser.parse_args()
    selected = args.documents or ['escopo', 'manual', 'comparacao']
    if 'escopo' in selected:
        build(['docs/escopo-mvp.md'], 'docs/escopo-mvp.pdf')
    if 'manual' in selected:
        build(['docs/uso.md', 'docs/capacidades.md', 'docs/validacao.md', 'docs/investigacao-tokens.md', 'docs/fluxo-completo.md', 'docs/medicao-por-funcao.md', 'docs/matriz-funcionalidades.md', 'docs/medicao-catalogo.md'], 'docs/manual.pdf')
    if 'comparacao' in selected and (root/'docs/comparacao-tokens.md').exists():
        build(['docs/comparacao-tokens.md'], 'docs/comparacao-tokens.pdf', include_diagram=False)
    if 'matriz' in selected:
        build(['docs/matriz-funcionalidades.md'], 'docs/matriz-funcionalidades.pdf', include_diagram=False)

    if 'catalogo' in selected:
        build(['docs/medicao-catalogo.md'], 'docs/medicao-catalogo.pdf', include_diagram=False)
