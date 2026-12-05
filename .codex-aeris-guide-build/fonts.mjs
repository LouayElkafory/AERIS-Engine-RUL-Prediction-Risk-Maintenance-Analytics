import { GlobalFonts } from '@napi-rs/canvas';
console.log(GlobalFonts.families.slice(0,80).map(x=>x.family).join('\n'));
