import Icons from './Icons.svelte';
import { openPop } from './pop.ts';

const PICK =
  'Folder Kanban Flask TestTube BookOpen DocumentText PenNib PresentationPlay Presentation2 Microphone Database Pie Chart2 Cpu CodeSquare Window Server Bug Rocket Verified ShieldCheck Sparkles Image Palette2 Camera Video MusicNote Gamepad Wallet Coins ShoppingBag Ticket Airplane Map MapPoint Bed Compass Globe Calendar Checklist CommentDots Users GraduationCap LanguageCircle HeartPulse Heart Home2 Coffee MoonSleep Leaf Fire Star Crown Flag'.split(
    ' ',
  );

export function pickIcon(anchor, cur, set, list = PICK) {
  openPop({ key: 'icons', cls: 'icons', side: 'below', anchor, pick: set, C: Icons, m: { list, cur } });
}
