import {
  BATTING_SHOTS,
  BOWLING_OUTCOMES,
  COMMENTARY_LANGUAGES,
  COMMENTARY_STYLES,
  COMMENTARY_STYLE_PROFILES,
  GAME_MODES,
} from '../utils/constants.js';

const PANEL_ROTATION = [
  COMMENTARY_STYLES.AAKASH,
  COMMENTARY_STYLES.SHASTRI,
  COMMENTARY_STYLES.HARSHA,
  COMMENTARY_STYLES.SEHWAG,
];

const FIELDER_HINDI = {
  'BACKWARD POINT': 'बैकवर्ड पॉइंट',
  'EXTRA COVER': 'एक्स्ट्रा कवर',
  'LONG OFF': 'लॉन्ग ऑफ',
  'LONG ON': 'लॉन्ग ऑन',
  'DEEP MID-WICKET': 'डीप मिड-विकेट',
  'SQUARE LEG': 'स्क्वायर लेग',
  'THIRD MAN': 'थर्ड मैन',
};

const DELIVERY_HINDI = {
  STRAIGHT: 'सीधी गेंद',
  YORKER: 'यॉर्कर',
  'SHORT BALL': 'शॉर्ट बॉल',
  OUTSWINGER: 'आउटस्विंगर',
  'SLOWER DELIVERY': 'स्लोअर बॉल',
  'FAST BALL': 'तेज़ गेंद',
  'SLOW BALL': 'धीमी गेंद',
  BOUNCER: 'बाउंसर',
  'SPIN VARIATION': 'फिरकी गेंद',
};

const SHOT_HINDI = {
  [BATTING_SHOTS.STRAIGHT_DRIVE]: 'स्ट्रेट ड्राइव',
  [BATTING_SHOTS.COVER_DRIVE]: 'कवर ड्राइव',
  [BATTING_SHOTS.SQUARE_CUT]: 'स्क्वायर कट',
  [BATTING_SHOTS.PULL_SHOT]: 'पुल शॉट',
  [BATTING_SHOTS.SWEEP_SHOT]: 'स्वीप शॉट',
  [BATTING_SHOTS.HELICOPTER_SHOT]: 'हेलिकॉप्टर शॉट',
};

const DEVANAGARI_VOWELS = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri',
  ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o',
};

const DEVANAGARI_CONSONANTS = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'ny',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h',
  क़: 'q', ख़: 'kh', ग़: 'g', ज़: 'z', ड़: 'r', ढ़: 'rh', फ़: 'f',
};

const DEVANAGARI_MATRAS = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
};

const NUKTA_MAP = {
  क: 'q', ख: 'kh', ग: 'g', ज: 'z', ड: 'r', ढ: 'rh', फ: 'f',
};

/**
 * Converts Devanagari Hindi cricket commentary into crisp Indian-English phonetic Hinglish
 * so Indian-English voices (like Microsoft Ravi en-IN) pronounce every Hindi word naturally
 * while the broadcast HUD displays genuine Devanagari Hindi!
 */
export function transliterateDevanagariToHinglish(input) {
  const str = String(input || '');
  if (!/[\u0900-\u097F]/.test(str)) {
    return str;
  }

  let out = '';
  const chars = [...str];
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];

    if (ch === '।') {
      out += '. ';
      continue;
    }
    if (ch === 'ं' || ch === 'ँ') {
      out += 'n';
      continue;
    }
    if (ch === 'ः') {
      out += 'h';
      continue;
    }
    if (ch === '्' || ch === '़') {
      continue;
    }
    if (DEVANAGARI_VOWELS[ch]) {
      out += DEVANAGARI_VOWELS[ch];
      continue;
    }

    if (DEVANAGARI_CONSONANTS[ch]) {
      let base = DEVANAGARI_CONSONANTS[ch];
      let nextIdx = i + 1;
      if (chars[nextIdx] === '़') {
        base = NUKTA_MAP[ch] ?? base;
        nextIdx += 1;
      }

      const after = chars[nextIdx];
      if (after === '्') {
        // Halant suppresses inherent 'a'
        out += base;
        i = nextIdx;
      } else if (DEVANAGARI_MATRAS[after]) {
        out += base + DEVANAGARI_MATRAS[after];
        i = nextIdx;
      } else {
        // Drop schwa at word end (natural spoken Hindi!)
        const isWordEnd = !after || !/[\u0900-\u097F]/.test(after) || after === '।';
        out += isWordEnd ? base : `${base}a`;
        i = nextIdx - 1;
      }
      continue;
    }

    out += ch;
  }

  // Natural phonetic polish for common cricket broadcast Hindi words in Indian English TTS
  return out
    .replace(/\bare\b/gi, 'arey')
    .replace(/\bvaah\b/gi, 'waah')
    .replace(/\bbhaaee\b/gi, 'bhai')
    .replace(/\bchhah\b/gi, 'chhe')
    .replace(/\bran\b/gi, 'run')
    .replace(/\bmeetar\b/gi, 'meter')
    .replace(/\blaind\b/gi, 'land')
    .replace(/\buraa\b/gi, 'uda')
    .replace(/\bshot\b/gi, 'shot')
    .replace(/\bhelikoptar\b/gi, 'helicopter')
    .replace(/\baakash\b/gi, 'aakash')
    .replace(/\bvaanee\b/gi, 'vaani')
    .replace(/\bkriket\b/gi, 'cricket')
    .replace(/\bshaa?yaree\b/gi, 'shayari')
    .replace(/\bkleen\b/gi, 'clean')
    .replace(/\bbold\b/gi, 'bowled')
    .replace(/\bbaundaree\b/gi, 'boundary')
    .replace(/\bstediyam\b/gi, 'stadium')
    .replace(/\bpeeldar\b|\bpheeldar\b/gi, 'fielder')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Indian Broadcast Cricket Commentary Engine (Hindi & English).
 * Features 4 signature Indian commentator styles (Aakash-Vani, Tracer Bullet,
 * Voice of Cricket, Desi Swag) plus an All-Star Panel rotation, returning both
 * the tailored line AND speaker/prosody metadata for every ball.
 */
export class CommentaryEngine {
  constructor() {
    this.rotationIndex = 0;
  }

  #normalizeLang(lang) {
    return lang === COMMENTARY_LANGUAGES.HINDI
      ? COMMENTARY_LANGUAGES.HINDI
      : COMMENTARY_LANGUAGES.ENGLISH;
  }

  resolveActiveStyle(requestedStyle = COMMENTARY_STYLES.AAKASH) {
    if (requestedStyle === COMMENTARY_STYLES.PANEL) {
      return PANEL_ROTATION[this.rotationIndex % PANEL_ROTATION.length];
    }
    return COMMENTARY_STYLE_PROFILES[requestedStyle]
      ? requestedStyle
      : COMMENTARY_STYLES.AAKASH;
  }

  #pick(options) {
    const line = options[this.rotationIndex % options.length];
    this.rotationIndex += 1;
    return line;
  }

  getSpeakerBadge(language, style = COMMENTARY_STYLES.AAKASH) {
    const lang = this.#normalizeLang(language);
    const resolved =
      style === COMMENTARY_STYLES.PANEL
        ? COMMENTARY_STYLE_PROFILES[COMMENTARY_STYLES.PANEL]
        : COMMENTARY_STYLE_PROFILES[style] ?? COMMENTARY_STYLE_PROFILES[COMMENTARY_STYLES.AAKASH];
    return lang === COMMENTARY_LANGUAGES.HINDI ? resolved.badgeHi : resolved.badgeEn;
  }

  #wrapPacket(text, language, activeStyle, excitement = 'normal') {
    const lang = this.#normalizeLang(language);
    return {
      text,
      speakTextHinglish: lang === COMMENTARY_LANGUAGES.HINDI ? transliterateDevanagariToHinglish(text) : text,
      language: lang,
      style: activeStyle,
      speaker: this.getSpeakerBadge(lang, activeStyle),
      excitement,
    };
  }

  getStylePreviewPacket(style, language) {
    const lang = this.#normalizeLang(language);
    const activeStyle =
      style === COMMENTARY_STYLES.PANEL ? COMMENTARY_STYLES.AAKASH : this.resolveActiveStyle(style);

    if (style === COMMENTARY_STYLES.PANEL) {
      const text =
        lang === COMMENTARY_LANGUAGES.HINDI
          ? 'ऑल-स्टार इंडियन कॉमेंट्री पैनल लाइव है! आकाश-वाणी, ट्रेसर बुलेट, क्लासिक और देसी स्वैग — हर गेंद पर नया अंदाज़!'
          : 'Indian All-Star Commentary Panel live! Rotating Aakash, Shastri, Harsha, and Sehwag styles every delivery!';
      return this.#wrapPacket(text, lang, COMMENTARY_STYLES.PANEL, 'four');
    }

    const previews = {
      [COMMENTARY_STYLES.AAKASH]: {
        hi: 'नमस्कार दोस्तों, आकाश-वाणी बॉक्स से स्वागत है! बल्ला बोलेगा, शायरी चलेगी और हर गेंद पर धमाका होगा!',
        en: 'Welcome to the Aakash-Vani box! Rhymes ready, willow gleaming — get set for fireworks under the lights!',
      },
      [COMMENTARY_STYLES.SHASTRI]: {
        hi: 'ट्रेसर बुलेट बॉक्स लाइव है! स्टेडियम खचाखच भरा है — और गेंद गोली की रफ़्तार से जाने वाली है!',
        en: 'Tracer Bullet broadcast live! The stadium is electric — brace yourself for thunder under the lights!',
      },
      [COMMENTARY_STYLES.HARSHA]: {
        hi: 'वॉइस ऑफ़ क्रिकेट से आपका स्वागत है! आइए इस खूबसूरत रात में शुद्ध क्रिकेट और कला का आनंद लें!',
        en: 'Hello and welcome to this gorgeous evening of cricket! Let us savour the artistry of bat versus ball.',
      },
      [COMMENTARY_STYLES.SEHWAG]: {
        hi: 'देसी स्वैग कॉमेंट्री चालू है बॉस! अपना सिंपल रूल है — गेंद देखो और बाउंड्री के पार भेजो!',
        en: 'Desi Swag box is open! Simple cricket formula tonight — see the ball, smash the ball!',
      },
    };

    return this.#wrapPacket(previews[activeStyle][lang], lang, activeStyle, 'four');
  }

  getWelcomePacket(mode, language, requestedStyle = COMMENTARY_STYLES.AAKASH) {
    const lang = this.#normalizeLang(language);
    const activeStyle = this.resolveActiveStyle(requestedStyle);

    if (lang === COMMENTARY_LANGUAGES.HINDI) {
      const byStyle = {
        [COMMENTARY_STYLES.AAKASH]:
          mode === GAME_MODES.BOWLING
            ? 'स्वागत है आकाश-वाणी में! गेंदबाज़ रन-अप पर तैयार — क्या आज स्टंप्स की बत्ती गुल होगी?'
            : 'चमकती फ्लडलाइट्स और सजी हुई पिच! बल्लेबाज़ तैयार — चलिए शुरू करते हैं रनों की बरसात!',
        [COMMENTARY_STYLES.SHASTRI]:
          mode === GAME_MODES.BOWLING
            ? 'स्टेडियम में ज़बरदस्त रोमांच! गेंदबाज़ पूरी रफ़्तार से आक्रमण के लिए तैयार!'
            : 'बल्लेबाज़ क्रीज़ पर आ चुके हैं! अब होगा रफ़्तार और ताक़त का महामुक़ाबला!',
        [COMMENTARY_STYLES.HARSHA]:
          mode === GAME_MODES.BOWLING
            ? 'खूबसूरत शाम, हरी घास और सख्त पिच — आइए देखें गेंदबाज़ अपनी लाइन और लेंथ से क्या जादू करते हैं।'
            : 'क्या शानदार माहौल है! बल्लेबाज़ गार्ड ले रहे हैं, हर गेंद एक नई कहानी लिखेगी।',
        [COMMENTARY_STYLES.SEHWAG]:
          mode === GAME_MODES.BOWLING
            ? 'बॉल हाथ में है बॉस! डालो सटीक यॉर्कर और भेजो बल्लेबाज़ को सीधा पैवेलियन!'
            : 'क्रीज़ पर डट जाओ भाई! पहली गेंद से ही गेंदबाज़ पर दबाव बनाना है — खेल शुरू!',
      };
      return this.#wrapPacket(byStyle[activeStyle], lang, activeStyle, 'normal');
    }

    const byStyleEn = {
      [COMMENTARY_STYLES.AAKASH]:
        mode === GAME_MODES.BOWLING
          ? 'Lights blazing and stumps gleaming! Time to bowl rockets and turn the game around!'
          : 'Floodlights on, willow shining — let the boundaries and rhymes begin!',
      [COMMENTARY_STYLES.SHASTRI]:
        mode === GAME_MODES.BOWLING
          ? 'Electric atmosphere under lights! The bowler is steaming in to rattle the timber!'
          : 'The stage is set and the crowd is roaring! Time to unleash the tracer bullets!',
      [COMMENTARY_STYLES.HARSHA]:
        mode === GAME_MODES.BOWLING
          ? 'A wonderful evening for fast and spin bowling — precision and patience will tell the tale.'
          : 'What a marvelous setting under floodlights! The striker takes guard for an intriguing contest.',
      [COMMENTARY_STYLES.SEHWAG]:
        mode === GAME_MODES.BOWLING
          ? 'Ball in hand, target the stumps — no mercy for the batter tonight!'
          : 'Guard taken and eyes set! Watch the ball and send it sailing over the ropes!',
    };
    return this.#wrapPacket(byStyleEn[activeStyle], lang, activeStyle, 'normal');
  }

  /**
   * Generates a stylized Indian broadcast commentary packet for EVERY Batting / Practice ball!
   */
  getBattingOutcomePacket(payload, language, requestedStyle = COMMENTARY_STYLES.AAKASH) {
    const lang = this.#normalizeLang(language);
    const activeStyle = this.resolveActiveStyle(requestedStyle);
    const {
      connected,
      runs = 0,
      caughtOut = false,
      caughtBy = null,
      fieldedBy = null,
      isEdge = false,
      shotType = BATTING_SHOTS.STRAIGHT_DRIVE,
      distanceMeters = 0,
      label = 'DOT BALL',
    } = payload || {};

    const shotHi = SHOT_HINDI[shotType] ?? 'शॉट';
    const fielderHi = FIELDER_HINDI[fieldedBy || caughtBy] ?? 'फील्डर';
    const fielderEn = (fieldedBy || caughtBy || 'the fielder').toLowerCase();
    const dist = distanceMeters || 76;

    // 1. CAUGHT OUT
    if (caughtOut) {
      const lines = {
        [COMMENTARY_STYLES.AAKASH]: {
          hi: [
            `ऊँचा गया, लंबा नहीं गया! ${fielderHi} ने लपका शानदार कैच — बल्लेबाज़ बोले ओह नो, गेंदबाज़ बोले लेट्स गो!`,
            `हवा में खेला ${shotHi} और पड़ गए मुश्किल में! ${fielderHi} के हाथों में सीधा कैच — आउट!`,
          ],
          en: [
            `High in the sky, short on distance! ${fielderEn} takes it cleanly — big wicket falls!`,
            `Mistimed ${shotType.toLowerCase()} finds ${fielderEn} instead of the stands — that's OUT!`,
          ],
        },
        [COMMENTARY_STYLES.SHASTRI]: {
          hi: [
            `हवा में गेंद और ${fielderHi} ने कर लिया ज़बरदस्त कैच! बड़ा विकेट — आउट!`,
            `गलत टाइमिंग की भारी क़ीमत! सीधे ${fielderHi} के हाथों में — आउट!`,
          ],
          en: [
            `UP IN THE AIR AND TAKEN! Brilliant catch at ${fielderEn} — huge breakthrough!`,
            `Slogged off the toe of the bat and pouched at ${fielderEn}! Out he goes!`,
          ],
        },
        [COMMENTARY_STYLES.HARSHA]: {
          hi: [
            `टाइमिंग थोड़ी चूक गई और ${fielderHi} ने बड़े धैर्य से कैच पकड़ लिया। बेहतरीन फील्डिंग।`,
            `ऊँचा शॉट खेलने का जोखिम भारी पड़ा — ${fielderHi} के सुरक्षित हाथों में गेंद।`,
          ],
          en: [
            `Didn't quite get hold of that ${shotType.toLowerCase()}, and ${fielderEn} settles calmly underneath it — out.`,
            `That's the beauty and danger of the lofted stroke — safely gathered at ${fielderEn}.`,
          ],
        },
        [COMMENTARY_STYLES.SEHWAG]: {
          hi: [
            `अरे भाई, स्टैंड्स में भेजना था, ${fielderHi} को गिफ्ट दे दिया! सीधा कैच — टाटा, बाय-बाय!`,
            `बड़ा शॉट मारने के चक्कर में दे बैठे आसान कैच! ${fielderHi} खुश, बल्लेबाज़ निराश!`,
          ],
          en: [
            `Meant for the crowd, gifted straight to ${fielderEn}! Catch taken — bye-bye batter!`,
            `Mistimed slog right into the waiting hands at ${fielderEn} — out!`,
          ],
        },
      };
      return this.#wrapPacket(this.#pick(lines[activeStyle][lang]), lang, activeStyle, 'wicket');
    }

    // 2. SIX!
    if (runs === 6) {
      const isHeli = shotType === BATTING_SHOTS.HELICOPTER_SHOT;
      const isPull = shotType === BATTING_SHOTS.PULL_SHOT;
      const lines = {
        [COMMENTARY_STYLES.AAKASH]: {
          hi: isHeli
            ? [
                `अरे वाह भाई वाह! हेलिकॉप्टर उड़ा है और सीधा ${dist} मीटर दूर दर्शकों के बीच लैंड हुआ है — छह रन!`,
                `माही स्टाइल हेलिकॉप्टर शॉट! गेंदबाज़ बोले त्राहिमाम, बल्लेबाज़ बोले बल्ले-बल्ले — गगनचुंबी छक्का!`,
              ]
            : [
                `गेंद गई तारामंडल में! शानदार ${shotHi} और ${dist} मीटर लंबा छक्का — पैसा वसूल क्रिकेट!`,
                `ये गेंद नहीं रॉकेट है! ${shotHi} पर सीधा बाउंड्री पार टिकट कट गया — मैक्सिमम छह रन!`,
              ],
          en: isHeli
            ? [
                `Helicopter cleared for takeoff! Whipped ${dist} meters into the upper tier — unbelievable SIX!`,
                `Bottom-hand magic! That trademark Helicopter Shot has its own boarding pass into the crowd — SIX!`,
              ]
            : [
                `Into the orbit! A dazzling ${shotType.toLowerCase()} flying ${dist} meters — pure box-office SIX!`,
                `Middle of the willow and straight into the night sky — ${dist} meters for a glorious SIX!`,
              ],
        },
        [COMMENTARY_STYLES.SHASTRI]: {
          hi: isHeli
            ? [
                `हेलिकॉप्टर शॉट!! गोली की रफ़्तार से ${dist} मीटर दूर स्टैंड्स में — ज़बरदस्त छक्का!`,
                `अविश्वसनीय हेलिकॉप्टर प्रहार! स्टेडियम का हर दर्शक झूम उठा — छह रन!`,
              ]
            : [
                `गोली की रफ़्तार से गया है ${shotHi}! बहुत ऊँचा, बहुत दूर — ${dist} मीटर लंबा छक्का!`,
                `करारा प्रहार! सीधा दर्शकों के बीच गिरी गेंद — दमदार छह रन!`,
              ],
          en: isHeli
            ? [
                `HELICOPTER SHOT INTO THE CROWD! Whipped off the toes like a tracer bullet — ${dist} meters for SIX!`,
                `HIGH, HANDSOME, AND UNBELIEVABLE! That Helicopter Shot just lit up the stadium for SIX!`,
              ]
            : [
                `IT'S GONE LIKE A TRACER BULLET! ${shotType} sailing ${dist} meters into the stands — SIX!`,
                `CRUNCHED OVER THE ROPES! ${isPull ? 'Thunderous Pull Shot' : shotType} — the crowd erupts for SIX!`,
              ],
        },
        [COMMENTARY_STYLES.HARSHA]: {
          hi: isHeli
            ? [
                `यॉर्कर पर हेलिकॉप्टर शॉट! कलाई की क्या अद्भुत ताक़त और कला है — ${dist} मीटर दूर छक्का!`,
                `गेंदबाज़ ने सटीक गेंद डाली, लेकिन हेलिकॉप्टर शॉट के सामने हर प्लान फेल — छह रन!`,
              ]
            : [
                `ज़्यादा ज़ोर नहीं, बस शुद्ध टाइमिंग! मखमली ${shotHi} सीधे ${dist} मीटर दूर छह रनों के लिए!`,
                `क्या दर्शनीय ${shotHi} है! क्रिकेट की खूबसूरती का जीता-जागता प्रमाण — छह रन!`,
              ],
          en: isHeli
            ? [
                `Extraordinary wrist work! Turning a pinpoint yorker into an ${dist}-meter Helicopter SIX — what a gift!`,
                `Oh, what a sight under floodlights! The iconic Helicopter Shot glides effortlessly over the rope for SIX!`,
              ]
            : [
                `Effortless grace meets pure power! That ${shotType.toLowerCase()} sails ${dist} meters for a majestic SIX!`,
                `Oh, that is glorious timing! Doesn't even swing wildly — just launches a ${shotType.toLowerCase()} for SIX!`,
              ],
        },
        [COMMENTARY_STYLES.SEHWAG]: {
          hi: isHeli
            ? [
                `अरे भाई, गेंदबाज़ पर थोड़ा रहम खाओ! हेलिकॉप्टर शॉट सीधा छत पर — ${dist} मीटर लंबा छक्का!`,
                `बॉल देखी, कलाई घुमाई और हेलिकॉप्टर उड़ा दिया! सीधा छह रन बॉस!`,
              ]
            : [
                `देखो बॉल गई, बॉल गई — और बाउंड्री के बाहर गिर गई! ${shotHi} पर ज़बरदस्त छक्का!`,
                `अपना सिंपल फॉर्मूला है भाई — गेंद देखो और ${dist} मीटर दूर भेजो! शानदार छक्का!`,
              ],
          en: isHeli
            ? [
                `Have some mercy on the bowler! That Helicopter Shot just cleared ${dist} meters for a monster SIX!`,
                `Yorker? No problem! Bottom-hand Helicopter whip straight into the stands — SIX!`,
              ]
            : [
                `See ball, hit ball — simple cricket! That ${shotType.toLowerCase()} flies ${dist} meters for SIX!`,
                `Going, going, GONE! Smashed clean out of the park with a fearless ${shotType.toLowerCase()}!`,
              ],
        },
      };
      return this.#wrapPacket(this.#pick(lines[activeStyle][lang]), lang, activeStyle, 'six');
    }

    // 3. FOUR!
    if (runs === 4) {
      const isCut = shotType === BATTING_SHOTS.SQUARE_CUT;
      const isCover = shotType === BATTING_SHOTS.COVER_DRIVE;
      const lines = {
        [COMMENTARY_STYLES.AAKASH]: {
          hi: isCut
            ? [
                `नज़ाकत और ताक़त का मेल! बिजली जैसा स्क्वायर कट, फील्डर बने दर्शक — चार रन!`,
                `पॉइंट के पास से गोली की तरह निकला स्क्वायर कट — शानदार चौका!`,
              ]
            : isCover
              ? [
                  `इस कवर ड्राइव को फ्रेम करवा कर दीवार पर टाँग दीजिए! मखमली चार रन!`,
                  `क्लासिक कवर ड्राइव! गैप ढूँढा और गेंद सीमा रेखा पार — चार रन!`,
                ]
              : [
                  `लाजवाब ${shotHi}! घास को चूमती हुई गेंद गई बाउंड्री पार — चार रन!`,
                  `बल्ला चला तो तालियाँ बजीं! दमदार ${shotHi} पर मिलेंगे पूरे चार रन!`,
                ],
          en: isCut
            ? [
                `Sharp as a razor! That Square Cut flashes past point while fielders turn into spectators — FOUR!`,
                `Width offered, punishment delivered! Cracking Square Cut races for FOUR!`,
              ]
            : [
                `Frame that ${shotType.toLowerCase()} and hang it in a museum! Pure class racing away for FOUR!`,
                `Threads the needle cleanly! Glorious ${shotType.toLowerCase()} all along the carpet for FOUR!`,
              ],
        },
        [COMMENTARY_STYLES.SHASTRI]: {
          hi: [
            `गोली की तरह निकला ${shotHi}! कोई फील्डर नहीं रोक सकता — करारा चौका!`,
            `शानदार प्रहार! तेज़ी से सीमा रेखा पार गई गेंद — चार रन!`,
          ],
          en: [
            `GONE LIKE A TRACER BULLET! Cracking ${shotType.toLowerCase()} splits the outfield for FOUR!`,
            `SLASHED TO THE FENCE! Electrifying ${shotType.toLowerCase()} — four runs all the way!`,
          ],
        },
        [COMMENTARY_STYLES.HARSHA]: {
          hi: [
            `क्या नज़ाकत भरा ${shotHi} है! बिना ज़्यादा ताक़त लगाए गैप से निकाले चार रन!`,
            `मखमल की तरह फिसली गेंद हरी घास पर — क्लासिक ${shotHi}, चौका!`,
          ],
          en: [
            `Pure velvet off the willow! Just caressed that ${shotType.toLowerCase()} into the gap for FOUR!`,
            `Didn't try to over-hit it at all — pure cricket artistry with a textbook ${shotType.toLowerCase()} for FOUR!`,
          ],
        },
        [COMMENTARY_STYLES.SEHWAG]: {
          hi: isCut
            ? [
                `गेंदबाज़ ने दी रूम और बल्लेबाज़ ने कर दिया बूम! स्क्वायर कट पर करारा चौका!`,
                `पॉइंट के बगल से भगा दी गाड़ी! शानदार स्क्वायर कट — चार रन बॉस!`,
              ]
            : [
                `बल्ले के बीचों-बीच चिपकाया ${shotHi} और गैप में भगाया — चार रन मिल गए बॉस!`,
                `फील्डर दौड़ते रह गए और गेंद चौका खा गई! दमदार ${shotHi}!`,
              ],
          en: [
            `Give him width and BOOM! That ${shotType.toLowerCase()} races past everyone for FOUR!`,
            `Fielders just chasing shadows! Bold ${shotType.toLowerCase()} slams into the rope for FOUR!`,
          ],
        },
      };
      return this.#wrapPacket(this.#pick(lines[activeStyle][lang]), lang, activeStyle, 'four');
    }

    // 4. RUNNING 1 / 2 / 3 RUNS OR FIELDED DOT BALL
    if (connected) {
      if (runs === 0) {
        if (lang === COMMENTARY_LANGUAGES.HINDI) {
          const text = fieldedBy
            ? activeStyle === COMMENTARY_STYLES.AAKASH
              ? `चीते जैसी फुर्ती! ${fielderHi} ने डाइव लगाकर रोकी गेंद — कोई रन नहीं!`
              : `${fielderHi} की शानदार फील्डिंग! गेंद को रोका और तुरंत कीपर को थ्रो किया — डॉट बॉल!`
            : `बल्ले का किनारा लगा, गेंद पास ही रुक गई — कोई रन नहीं!`;
          return this.#wrapPacket(text, lang, activeStyle, 'normal');
        }
        const textEn = fieldedBy
          ? activeStyle === COMMENTARY_STYLES.SHASTRI
            ? `ELECTRIC FIELDING AT ${fieldedBy}! Throws himself sideways and cuts off the run — dot ball!`
            : `Sharp stop at ${fielderEn} with a crisp return to the keeper — no run!`
          : `Thick edge dies inside the circle — dot ball.`;
        return this.#wrapPacket(textEn, lang, activeStyle, 'normal');
      }

      if (lang === COMMENTARY_LANGUAGES.HINDI) {
        const runWord = runs === 1 ? 'एक रन' : runs === 2 ? 'दो रन' : 'तीन रन';
        const linesHi = {
          [COMMENTARY_STYLES.AAKASH]: fieldedBy
            ? `गैप में खेला ${shotHi}, ${fielderHi} ने रोकी गेंद — पर बल्लेबाज़ों ने चीते की रफ़्तार से ${runWord} चुरा लिए!`
            : `समझदारी भरा ${shotHi} और विकेटों के बीच तेज़ दौड़ — खाते में जुड़े ${runWord}!`,
          [COMMENTARY_STYLES.SHASTRI]: fieldedBy
            ? `तेज़ ${shotHi}! ${fielderHi} ने डाइव लगाकर बाउंड्री बचाई, बल्लेबाज़ों को मिले ${runWord}!`
            : `फुर्तीली दौड़ विकेटों के बीच! शानदार ${shotHi} पर ${runWord}!`,
          [COMMENTARY_STYLES.HARSHA]: isEdge
            ? `बल्ले का हल्का किनारा लगा, लेकिन सुरक्षित जगह गिरी गेंद — एक उपयोगी रन।`
            : `बढ़िया प्लेसमेंट और बढ़िया रनिंग बिटवीन द विकेट्स — आराम से पूरे किए ${runWord}।`,
          [COMMENTARY_STYLES.SEHWAG]: fieldedBy
            ? `${fielderHi} ने रोक लिया चौका, पर ${runWord} तो बल्लेबाज़ ने आराम से ले लिए बॉस!`
            : `सिंगल-डबल भी ज़रूरी हैं भाई! ${shotHi} पर फटाफट लिए ${runWord}!`,
        };
        return this.#wrapPacket(linesHi[activeStyle], lang, activeStyle, 'normal');
      }

      const runText = runs === 1 ? 'a brisk single' : runs === 2 ? 'two well-run runs' : 'three superb runs';
      const linesEn = {
        [COMMENTARY_STYLES.AAKASH]: fieldedBy
          ? `Nice ${shotType.toLowerCase()}, cut off sharply at ${fielderEn} — quick feet bring ${runText}!`
          : `Smart placement off the ${shotType.toLowerCase()} — keeping the scoreboard ticking with ${runText}!`,
        [COMMENTARY_STYLES.SHASTRI]: fieldedBy
          ? `Punched into the outfield! ${fielderEn} hauls it in and fires back to the keeper — ${runText}!`
          : `Hard running between the wickets! That ${shotType.toLowerCase()} fetches ${runText}!`,
        [COMMENTARY_STYLES.HARSHA]: isEdge
          ? `A fortunate outside edge drops safely away from the ring — they scamper through for a single.`
          : `Busy, intelligent batting — soft hands on the ${shotType.toLowerCase()} and ${runText}.`,
        [COMMENTARY_STYLES.SEHWAG]: fieldedBy
          ? `${fielderEn} saved the boundary, but you still pocket ${runText} easily!`
          : `Keep the board moving! Quick dash between the stumps for ${runText}!`,
      };
      return this.#wrapPacket(linesEn[activeStyle], lang, activeStyle, 'normal');
    }

    // 5. MISSED SWING / DOT BALL
    if (lang === COMMENTARY_LANGUAGES.HINDI) {
      const text =
        label === 'BALL MISSED'
          ? {
              [COMMENTARY_STYLES.AAKASH]: 'बल्ला घूमा हवा में, गेंद गई कीपर के दस्तानों में — लाजवाब गेंद, कोई रन नहीं!',
              [COMMENTARY_STYLES.SHASTRI]: 'बल्लेबाज़ पूरी तरह बीट! शानदार रफ़्तार से कीपर के पास गई गेंद — डॉट बॉल!',
              [COMMENTARY_STYLES.HARSHA]: 'बेहतरीन गेंदबाज़ी! बल्ले का किनारा छकाती हुई सीधी कीपर के हाथों में।',
              [COMMENTARY_STYLES.SEHWAG]: 'इस बार गेंदबाज़ जीत गया बॉस! हवा में चला बल्ला, कोई रन नहीं!',
            }[activeStyle]
          : {
              [COMMENTARY_STYLES.AAKASH]: 'अच्छी लाइन और लेंथ! बल्लेबाज़ ने सम्मान दिया — बढ़िया डॉट बॉल!',
              [COMMENTARY_STYLES.SHASTRI]: 'सटीक गेंदबाज़ी, पूरा दबाव! कोई रन नहीं!',
              [COMMENTARY_STYLES.HARSHA]: 'अनुशासित गेंदबाज़ी — बल्लेबाज़ को बाँधकर रखा है, डॉट बॉल।',
              [COMMENTARY_STYLES.SEHWAG]: 'डॉट बॉल! चलो कोई नहीं, अगली गेंद पर बड़ा शॉट आएगा!',
            }[activeStyle];
      return this.#wrapPacket(text, lang, activeStyle, 'normal');
    }

    const textEn =
      label === 'BALL MISSED'
        ? {
            [COMMENTARY_STYLES.AAKASH]: `Swing and fresh air! Straight through into the keeper's gloves — cracking dot ball!`,
            [COMMENTARY_STYLES.SHASTRI]: `BEATEN ALL ENDS UP! Whizzes past the outside edge — dot ball!`,
            [COMMENTARY_STYLES.HARSHA]: `A lovely delivery that beats the bat cleanly — right into the wicketkeeper's mitts.`,
            [COMMENTARY_STYLES.SEHWAG]: `Bowler wins that round! Swish of the willow and nothing on it — dot ball!`,
          }[activeStyle]
        : `Tight line and length through to the keeper — pressure-building dot ball.`;

    return this.#wrapPacket(textEn, lang, activeStyle, 'normal');
  }

  /**
   * Generates a stylized Indian broadcast commentary packet for EVERY Virtual Bowling delivery!
   */
  getBowlingOutcomePacket({ delivery, decision }, language, requestedStyle = COMMENTARY_STYLES.AAKASH) {
    const lang = this.#normalizeLang(language);
    const activeStyle = this.resolveActiveStyle(requestedStyle);
    const delLabel = delivery?.label || 'FAST BALL';
    const delHi = DELIVERY_HINDI[delLabel] ?? 'गेंद';
    const speed = delivery?.speedKmh || 136;
    const outcome = decision?.outcome || BOWLING_OUTCOMES.DOT_BALL;
    const runs = decision?.runsConceded ?? 0;

    // 1. CLEAN BOWLED / WICKET!
    if (decision?.isWicket || outcome === BOWLING_OUTCOMES.BOWLED) {
      const lines = {
        [COMMENTARY_STYLES.AAKASH]: {
          hi: [
            `डंडा गुल! बत्ती जल गई है और बल्लेबाज़ की पारी ख़त्म! ${speed} की रफ़्तार वाली घातक ${delHi} — क्लीन बोल्ड!`,
            `तिल्ली उड़ गई! स्टंप्स बिखर गए ताश के पत्तों की तरह! क्या लाजवाब ${delHi} — बड़ा विकेट!`,
          ],
          en: [
            `Lights flashing and timber flying! That ${speed} km/h ${delLabel.toLowerCase()} crashes the castle — CLEAN BOWLED!`,
            `Through the gate like magic! What a dream ${delLabel.toLowerCase()} — stumps shattered!`,
          ],
        },
        [COMMENTARY_STYLES.SHASTRI]: {
          hi: [
            `क्लीन बोल्ड!! ${speed} किलोमीटर प्रति घंटे की तूफ़ानी ${delHi} ने स्टंप्स उखाड़ फेंके — ज़बरदस्त विकेट!`,
            `सीधा स्टंप्स पर वार! गिल्लियाँ हवा में उड़ गईं — स्टेडियम में गूंज उठा शोर!`,
          ],
          en: [
            `TIMBER!! CLEANED HIM UP! A blistering ${speed} km/h ${delLabel.toLowerCase()} sends the stumps cartwheeling!`,
            `RIGHT THROUGH THE GATE! You cannot play those — absolute Jaffa of a ${delLabel.toLowerCase()}!`,
          ],
        },
        [COMMENTARY_STYLES.HARSHA]: {
          hi: [
            `गेंदबाज़ी की सर्वश्रेष्ठ कला! ${speed} की गति से बेहतरीन ${delHi} और स्टंप्स बिखर गए — क्लीन बोल्ड!`,
            `बल्लेबाज़ के पास इस सटीक ${delHi} का कोई जवाब नहीं था — शानदार विकेट।`,
          ],
          en: [
            `What a peach of a ${delLabel.toLowerCase()} at ${speed} km/h! Beats the defense completely — clean bowled!`,
            `A bowler's dream delivery! Curves in, hits the top of off, and lights up the zing bails!`,
          ],
        },
        [COMMENTARY_STYLES.SEHWAG]: {
          hi: [
            `गेंदबाज़ ने कर दिया काम तमाम! ${delHi} सीधा डंडे में — बल्लेबाज़ को बोलो टाटा, बाय-बाय!`,
            `स्टंप्स की बत्ती गुल और बल्लेबाज़ पैवेलियन में फुल! ज़बरदस्त ${delHi} बॉस!`,
          ],
          en: [
            `Lights out and stumps wrecked! ${speed} km/h ${delLabel.toLowerCase()} — bye-bye batter!`,
            `No chance against that ${delLabel.toLowerCase()}! Stumps flying — huge wicket!`,
          ],
        },
      };
      return this.#wrapPacket(this.#pick(lines[activeStyle][lang]), lang, activeStyle, 'wicket');
    }

    // 2. WIDE BALL
    if (decision?.isWide || outcome === BOWLING_OUTCOMES.WIDE) {
      const text =
        lang === COMMENTARY_LANGUAGES.HINDI
          ? {
              [COMMENTARY_STYLES.AAKASH]: 'लाइन थोड़ी भटक गई, अंपायर ने किए दोनों हाथ लंबे — वाइड बॉल!',
              [COMMENTARY_STYLES.SHASTRI]: 'ऑफ स्टंप के काफी बाहर — वाइड का इशारा, अतिरिक्त रन!',
              [COMMENTARY_STYLES.HARSHA]: 'दिशा थोड़ी चूक गई, वाइड बॉल — गेंदबाज़ को फिर से गेंद फेंकनी होगी।',
              [COMMENTARY_STYLES.SEHWAG]: 'अरे भाई, पिच के अंदर डालो! वाइड बॉल — एक मुफ़्त का रन मिल गया!',
            }[activeStyle]
          : `Drifting outside the tramlines — arms outstretched for a WIDE ball!`;
      return this.#wrapPacket(text, lang, activeStyle, 'normal');
    }

    // 3. SIX CONCEDED
    if (outcome === BOWLING_OUTCOMES.SIX) {
      const text =
        lang === COMMENTARY_LANGUAGES.HINDI
          ? {
              [COMMENTARY_STYLES.AAKASH]: `ओह! बल्लेबाज़ ने पढ़ ली ${delHi} और भेज दिया दर्शकों के बीच — छह रन!`,
              [COMMENTARY_STYLES.SHASTRI]: `सीधा स्टैंड्स में! बल्लेबाज़ ने ज़बरदस्त छक्का जड़ दिया — गेंदबाज़ पर दबाव!`,
              [COMMENTARY_STYLES.HARSHA]: `लेंथ थोड़ी चूक गई और बल्लेबाज़ ने पूरा फ़ायदा उठाया — शानदार छक्का।`,
              [COMMENTARY_STYLES.SEHWAG]: `थोड़ा स्लॉट में दे दी गेंद और बल्लेबाज़ ने ठोक दिया छक्का! अगली गेंद यॉर्कर डालो बॉस!`,
            }[activeStyle]
          : activeStyle === COMMENTARY_STYLES.SHASTRI
            ? `DISMISSED INTO THE STANDS! Expensive ${delLabel.toLowerCase()} launched for SIX!`
            : `The batter picked that ${delLabel.toLowerCase()} early and dispatched it for SIX!`;
      return this.#wrapPacket(text, lang, activeStyle, 'six');
    }

    // 4. FOUR CONCEDED
    if (outcome === BOWLING_OUTCOMES.FOUR) {
      const text =
        lang === COMMENTARY_LANGUAGES.HINDI
          ? `बल्लेबाज़ ने गैप ढूँढ लिया! ${delHi} पर करारा चौका — अगली गेंद पर सटीक वापसी ज़रूरी!`
          : `Timed crisply into the gap off that ${delLabel.toLowerCase()} — four runs conceded!`;
      return this.#wrapPacket(text, lang, activeStyle, 'four');
    }

    // 5. MISS / DOT BALL
    if (outcome === BOWLING_OUTCOMES.MISS || outcome === BOWLING_OUTCOMES.DOT_BALL || runs === 0) {
      const lines = {
        [COMMENTARY_STYLES.AAKASH]: {
          hi: [
            `लाजवाब ${delHi}! ${speed} की रफ़्तार से बल्लेबाज़ को बाँध दिया — एक और सुनहरी डॉट बॉल!`,
            `क्या सटीक टप्पा है! बल्लेबाज़ चकमा खा गए — कोई रन नहीं!`,
          ],
          en: [
            `Right on the money! That ${speed} km/h ${delLabel.toLowerCase()} keeps the batter guessing — dot ball!`,
            `Superb control and accuracy! Golden dot ball building real pressure!`,
          ],
        },
        [COMMENTARY_STYLES.SHASTRI]: {
          hi: [
            `ज़बरदस्त ${delHi} ${speed} की गति से! बल्लेबाज़ के पास कोई जवाब नहीं — डॉट बॉल!`,
            `कसी हुई गेंदबाज़ी! एक-एक रन के लिए तरस रहे हैं बल्लेबाज़ — डॉट बॉल!`,
          ],
          en: [
            `WHAT A CRACKER at ${speed} km/h! Whizzes past the bat — intense pressure, dot ball!`,
            `RIGHT IN THE BLOCKHOLE! Disciplined ${delLabel.toLowerCase()} — no run!`,
          ],
        },
        [COMMENTARY_STYLES.HARSHA]: {
          hi: [
            `अनुशासन और सटीकता का बेहतरीन संगम! ${delHi} पर बल्लेबाज़ केवल बचाव कर पाए — डॉट बॉल।`,
            `बढ़िया टप्पा, बढ़िया मूवमेंट — बल्लेबाज़ को बांधकर रखा है।`,
          ],
          en: [
            `Lovely rhythm and immaculate length on that ${delLabel.toLowerCase()} — another dot ball.`,
            `Pure craft with the leather ball! Keeps the scoring quiet with a crisp dot.`,
          ],
        },
        [COMMENTARY_STYLES.SEHWAG]: {
          hi: [
            `बल्लेबाज़ को कुछ समझ नहीं आया बॉस! ${speed} की रफ़्तार वाली ${delHi} — शानदार डॉट बॉल!`,
            `ऐसी ही गेंदें डालते रहो भाई, विकेट बस आने ही वाला है — डॉट बॉल!`,
          ],
          en: [
            `Batter completely clueless against that ${delLabel.toLowerCase()}! Keep bowling those — dot ball!`,
            `No room, no runs! Top bowling — the wicket is coming next!`,
          ],
        },
      };
      return this.#wrapPacket(this.#pick(lines[activeStyle][lang]), lang, activeStyle, 'normal');
    }

    // 6. 1 / 2 / 3 RUNS CONCEDED
    const runWordHi = runs === 1 ? 'एक रन' : runs === 2 ? 'दो रन' : `${runs} रन`;
    const text =
      lang === COMMENTARY_LANGUAGES.HINDI
        ? `अच्छी ${delHi}, बल्लेबाज़ ने गैप में धकेलकर सिर्फ़ ${runWordHi} लिया — कसा हुआ ओवर जारी!`
        : `Worked away off the ${delLabel.toLowerCase()} — smart fielding restricts it to ${runs === 1 ? 'a single' : `${runs} runs`}.`;
    return this.#wrapPacket(text, lang, activeStyle, 'normal');
  }

  getMatchSummaryPacket({ mode, summary }, language, requestedStyle = COMMENTARY_STYLES.AAKASH) {
    const lang = this.#normalizeLang(language);
    const activeStyle = this.resolveActiveStyle(requestedStyle);
    if (mode === GAME_MODES.BOWLING) {
      const text =
        lang === COMMENTARY_LANGUAGES.HINDI
          ? `स्पेल समाप्त! आंकड़े ${summary.bowlingFigures}, इकॉनमी ${summary.economyRate}! पूरे स्टेडियम की ज़ोरदार तालियाँ!`
          : `Spell complete! Finishing with figures of ${summary.bowlingFigures} and economy ${summary.economyRate}. Take a bow!`;
      return this.#wrapPacket(text, lang, activeStyle, 'four');
    }
    const text =
      lang === COMMENTARY_LANGUAGES.HINDI
        ? `पारी समाप्त! कुल स्कोर ${summary.scoreText}, स्ट्राइक रेट ${summary.strikeRate}! पैसा वसूल बल्लेबाज़ी!`
        : `Innings complete! Finishing on ${summary.scoreText} at a strike rate of ${summary.strikeRate}. What a thrilling knock!`;
    return this.#wrapPacket(text, lang, activeStyle, 'four');
  }
}
