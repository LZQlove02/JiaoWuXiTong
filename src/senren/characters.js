import { SENREN_CHARACTER_DEFS } from './characterKeys'
import murasame from '../assets/senren/character.png'
import fangno from '../assets/senren/fangno.png'
import makoto from '../assets/senren/makoto.png'
import lena from '../assets/senren/lena.png'

const characterImages = {
  murasame,
  fangno,
  makoto,
  lena
}

export const SENREN_CHARACTERS = SENREN_CHARACTER_DEFS.map((item) => ({
  ...item,
  src: characterImages[item.key]
}))
