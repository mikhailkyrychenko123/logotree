from pathlib import Path
import sys
p=Path(sys.argv[1])
s=p.read_text(encoding='utf-8')
a="""  frame.append(tile(sprites + 'traveler-office-avatars-30.png', owner.avatar, 6, 5, 'branch-face'));"""
b="""  if (/^data:image\\/(?:png|jpeg|webp);base64,/.test(owner.avatarData || '')) {
    const image = make('img', '');
    image.src = owner.avatarData;
    image.alt = '';
    Object.assign(image.style, { width: '100%', height: '100%', objectFit: 'cover' });
    frame.append(image);
    return frame;
  }
"""+a
assert s.count(a)==1
s=s.replace(a,b)
marker="    avatar: saved('logotree.travelerOfficeAvatar.v1', 0), homes: playerHomes"
if marker in s:
    s=s.replace(marker,"    avatar: saved('logotree.travelerOfficeAvatar.v1', 0), avatarData: saved('logotree.identitySettings.homesPreview.v1', {}).avatarData, homes: playerHomes")
p.write_text(s,encoding='utf-8')
