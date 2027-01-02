#!/usr/bin/env python3
"""Convert the JSON literal SPRITES in a local preview HTML to Kanvas v2."""
import argparse
import json
import re
import statistics
import string
from pathlib import Path


def read_sprites(path):
    # Parse JSON only; never execute the uploaded HTML/JavaScript.
    source = Path(path).read_text(encoding='utf-8')
    match = re.search(r'\bconst\s+SPRITES\s*=\s*', source)
    if not match:
        raise ValueError('Data SPRITES tidak ditemukan.')
    assets, _ = json.JSONDecoder().raw_decode(source[match.end():])
    return assets


def directions():
    result = {}
    for direction, back, mirror in [
        ('S', False, 'last'), ('SE', False, False), ('E', False, False),
        ('NE', True, False), ('N', True, 'last'), ('NW', True, True),
        ('W', False, True), ('SW', False, True),
    ]:
        entry = {'pose': 'back' if back else 'front',
                 'run': 'run_back' if back else 'run_front', 'mirror': mirror}
        if not back:
            entry['idle'] = 'idle_front'
        result[direction] = entry
    return result


def convert(assets, mapping, name):
    # Use one symbol per unique RGB across all frames. Alphanumeric first,
    # followed by standalone Unicode code points; dot remains transparent.
    symbols = iter(string.digits + string.ascii_uppercase + string.ascii_lowercase +
                   ''.join(chr(n) for n in range(0x391, 0x3aa) if chr(n).isalpha()) +
                   ''.join(chr(n) for n in range(0x3b1, 0x3ca) if chr(n).isalpha()) +
                   ''.join(chr(n) for n in range(0x4e00, 0x9fff)))
    colors, palette, frames, clips, poses = {}, {}, {}, {}, {}
    roles = ('pose_front', 'pose_back', 'idle_front', 'run_front', 'run_back')
    if len(set(mapping.values())) != len(roles):
        raise ValueError('Pilih lima sumber yang berbeda.')
    for role in roles:
        asset = assets[mapping[role]]
        source_frames = asset['frames']
        if not source_frames or (role.startswith('pose_') and len(source_frames) != 1):
            raise ValueError('Pose statis harus satu frame.')
        fw, fh = asset['width'], asset['height']
        measurements = []
        for frame in source_frames:
            rows = frame['rows']
            if len(rows) != fh or any(len(row) != fw for row in rows):
                raise ValueError('Dimensi frame tidak sesuai.')
            occupied = [(x,y) for y,row in enumerate(rows) for x,ch in enumerate(row) if ch != '.']
            if not occupied:
                raise ValueError('Frame kosong.')
            bottom = max(y for x,y in occupied)
            feet = [x for x,y in occupied if y == bottom]
            measurements.append(((min(feet)+max(feet)+1)/2, bottom+1))
        # A single ground anchor per clip retains the authored motion and
        # avoids shifting the whole canvas as an alternating foot lifts.
        anchor = [statistics.median(x for x,y in measurements), max(y for x,y in measurements)]
        entries = []
        for index, frame in enumerate(source_frames):
            def remap(ch):
                if ch == '.':
                    return '.'
                rgb = asset['palette'][ch].upper()
                if not re.fullmatch(r'#[0-9A-F]{6}', rgb):
                    raise ValueError('Warna tidak valid.')
                if rgb not in colors:
                    symbol = next(symbols)
                    colors[rgb] = symbol
                    palette[symbol] = rgb
                return colors[rgb]
            rows = [''.join(remap(ch) for ch in row) for row in frame['rows']]
            frame_id = role if role.startswith('pose_') else f'{role}_{index+1:02d}'
            frames[frame_id] = {'rows': rows, 'anchor': anchor}
            if not role.startswith('pose_'):
                duration = frame.get('duration_ms')
                if not isinstance(duration,(int,float)) or not 1 <= duration <= 60000:
                    raise ValueError('Durasi animasi tidak valid.')
                entries.append({'frame': frame_id, 'duration_ms': duration})
        if role.startswith('pose_'):
            poses[role[5:]] = role
        else:
            clips[role] = {'loop': True, 'frames': entries}
    return {'format':'kanvas-character','version':2,'name':name,'palette':palette,
            'frames':frames,'poses':poses,'animations':clips,'directionMap':directions()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path, nargs='?')
    parser.add_argument('--list', action='store_true', help='List the embedded sprite indexes.')
    parser.add_argument('--name', default='Karakter')
    for role in ('pose_front','pose_back','idle_front','run_front','run_back'):
        parser.add_argument('--'+role.replace('_','-'),type=int,help='Zero-based source index')
    args = parser.parse_args()
    assets = read_sprites(args.source)
    if args.list:
        for index, asset in enumerate(assets):
            print(index, asset.get('filename',''), asset['width'], 'x', asset['height'], len(asset['frames']), 'frame')
        return
    roles = ('pose_front','pose_back','idle_front','run_front','run_back')
    mapping = {role:getattr(args,role) for role in roles}
    if not args.output or any(index is None or not 0 <= index < len(assets) for index in mapping.values()):
        parser.error('Tentukan output dan kelima indeks sumber (lihat --list).')
    result = convert(assets,mapping,args.name)
    args.output.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')
    print(f"{len(result['frames'])} frame, {len(result['palette'])} warna: {args.output}")


if __name__ == '__main__':
    main()
