"""Conta tokens de JSON MCP com tiktoken opcional. Não mede a sessão do Codex."""
import argparse
import json
from pathlib import Path
import tiktoken

parser = argparse.ArgumentParser()
parser.add_argument('input', type=Path)
parser.add_argument('--encoding', default='o200k_base')
parser.add_argument('--output', type=Path)
args = parser.parse_args()
data = json.loads(args.input.read_text(encoding='utf-8-sig'))
encoding = tiktoken.get_encoding(args.encoding)

def count(value):
    text = json.dumps(value, ensure_ascii=False, separators=(',', ':'))
    return len(encoding.encode(text, disallowed_special=()))

report = {'encoding': args.encoding, 'scope': 'JSON serializado, sem contexto ou inferência',
          'schemas': {k: count(v) for k, v in data['schemas'].items()}, 'scenarios': []}
for scenario in data['results']:
    row = {'profile': scenario['profile'], 'count': scenario['count']}
    for route in ('previous', 'compact', 'source'):
        steps = [{'call': count(e['call']), 'result': count(e['result'])} for e in scenario[route]]
        row[route] = {'steps': steps, 'total': sum(s['call'] + s['result'] for s in steps)}
    row['reduction_percent'] = round(100 * (1 - row['compact']['total'] / row['previous']['total']), 2)
    previous = row['previous']['total'] + report['schemas']['previous']
    compact = row['compact']['total'] + report['schemas']['compact']
    source = row['source']['total'] + report['schemas']['source']
    row['with_schema_once'] = {'previous': previous, 'compact': compact, 'source': source,
                               'reduction_percent': round(100 * (1 - compact / previous), 2),
                               'source_reduction_percent': round(100 * (1 - source / previous), 2)}
    only_previous = row['previous']['total'] + report['schemas']['previous_organize']
    only_compact = row['compact']['total'] + report['schemas']['compact_organize']
    source_text = len(encoding.encode(scenario['sourceText'], disallowed_special=()))
    row['organize_only'] = {'previous': only_previous, 'compact': only_compact, 'source': source,
                            'source_reduction_percent': round(100 * (1 - source / only_previous), 2)}
    row['source_text_tokens'] = source_text
    row['source_plus_text'] = source + source_text
    row['previous_plus_text'] = only_previous + source_text
    row['source_plus_text_reduction_percent'] = round(100 * (1 - (source + source_text) / (only_previous + source_text)), 2)
    report['scenarios'].append(row)
output = json.dumps(report, ensure_ascii=False, indent=2) + '\n'
if args.output:
    args.output.write_text(output, encoding='utf-8')
else:
    print(output, end='')
