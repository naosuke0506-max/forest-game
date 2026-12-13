// 圖鑑の本の写真の配置（tools/codex/pack_books.py が書き出す。手で直さない）
//   座標は写真の幅・高さを 1 とした割合 [左, 上, 右, 下]。写真は tools/codex/build_books.py（Blender）で撮った物
export const BOOK_ART = {
  "res": [2400, 1600],
  "shelf": {
    "img": "./assets/codex/books/shelf.webp",
    "books": {"genshi": [0.1386, 0.2401, 0.2641, 0.4786], "chusei": [0.3066, 0.2613, 0.4192, 0.4815], "kinsei": [0.4659, 0.2763, 0.5662, 0.4883], "gendai": [0.6129, 0.2868, 0.7081, 0.486], "mirai": [0.7517, 0.2771, 0.8616, 0.4887], "zohyo": [0.1384, 0.7034, 0.2296, 0.8901], "kyoteki": [0.268, 0.6516, 0.3827, 0.8832], "shuryo": [0.4219, 0.6332, 0.5414, 0.882], "maou": [0.5817, 0.6206, 0.7117, 0.883], "shokei": [0.7487, 0.6621, 0.8616, 0.8857]},
    "plaques": {"hero": [0.5, 0.4919], "beast": [0.5, 0.9062]}
  },
  "themes": {
    "genshi": {
      "cover": "./assets/codex/books/genshi_cover.webp",
      "coverBox": [0.512, 0.0712, 0.9233, 0.9288],
      "open": "./assets/codex/books/genshi_open.webp",
      "pages": {"L": [0.1258, 0.114, 0.4973, 0.886], "R": [0.5027, 0.114, 0.8742, 0.886]},
      "spine": 0.5,
      "board": [0.1181, 0.1131, 0.8819, 0.8869]
    },
    "chusei": {
      "cover": "./assets/codex/books/chusei_cover.webp",
      "coverBox": [0.5127, 0.0848, 0.9142, 0.9152],
      "open": "./assets/codex/books/chusei_open.webp",
      "pages": {"L": [0.1275, 0.1174, 0.4971, 0.8826], "R": [0.5029, 0.1174, 0.8726, 0.8826]},
      "spine": 0.5,
      "board": [0.1194, 0.1184, 0.8806, 0.8815]
    },
    "kinsei": {
      "cover": "./assets/codex/books/kinsei_cover.webp",
      "coverBox": [0.5131, 0.091, 0.8882, 0.909],
      "open": "./assets/codex/books/kinsei_open.webp",
      "pages": {"L": [0.1326, 0.0987, 0.4968, 0.9013], "R": [0.5032, 0.0987, 0.8674, 0.9013]},
      "spine": 0.5,
      "board": [0.1213, 0.1011, 0.8787, 0.8989]
    },
    "gendai": {
      "cover": "./assets/codex/books/gendai_cover.webp",
      "coverBox": [0.5145, 0.0762, 0.9009, 0.9238],
      "open": "./assets/codex/books/gendai_open.webp",
      "pages": {"L": [0.1356, 0.1018, 0.4966, 0.8982], "R": [0.5034, 0.1018, 0.8644, 0.8982]},
      "spine": 0.5,
      "board": [0.1227, 0.1011, 0.8773, 0.8989]
    },
    "mirai": {
      "cover": "./assets/codex/books/mirai_cover.webp",
      "coverBox": [0.5084, 0.1064, 0.8863, 0.8936],
      "open": "./assets/codex/books/mirai_open.webp",
      "pages": {"L": [0.1337, 0.1347, 0.475, 0.8653], "R": [0.525, 0.1347, 0.8663, 0.8653]},
      "spine": 0.5,
      "board": [0.1206, 0.1134, 0.8794, 0.8866]
    },
    "zohyo": {
      "cover": "./assets/codex/books/zohyo_cover.webp",
      "coverBox": [0.5151, 0.1002, 0.8922, 0.8998],
      "open": "./assets/codex/books/zohyo_open.webp",
      "pages": {"L": [0.1385, 0.1176, 0.4964, 0.8824], "R": [0.5036, 0.1176, 0.8615, 0.8824]},
      "spine": 0.5,
      "board": [0.1241, 0.1169, 0.8759, 0.8831]
    },
    "kyoteki": {
      "cover": "./assets/codex/books/kyoteki_cover.webp",
      "coverBox": [0.5126, 0.0832, 0.9153, 0.9168],
      "open": "./assets/codex/books/kyoteki_open.webp",
      "pages": {"L": [0.1268, 0.1163, 0.4971, 0.8837], "R": [0.5029, 0.1163, 0.8732, 0.8837]},
      "spine": 0.5,
      "board": [0.1192, 0.1178, 0.8808, 0.8822]
    },
    "shuryo": {"cover": "./assets/codex/books/shuryo_cover.webp", "coverBox": [0.512, 0.0743, 0.9202, 0.9257]},
    "maou": {"cover": "./assets/codex/books/maou_cover.webp", "coverBox": [0.5113, 0.0774, 0.9245, 0.9226]},
    "shokei": {
      "cover": "./assets/codex/books/shokei_cover.webp",
      "coverBox": [0.5129, 0.0888, 0.9107, 0.9112],
      "open": "./assets/codex/books/shokei_open.webp",
      "pages": {"L": [0.1293, 0.1196, 0.497, 0.8804], "R": [0.503, 0.1196, 0.8707, 0.8804]},
      "spine": 0.5,
      "board": [0.1199, 0.1194, 0.8801, 0.8806]
    }
  }
};
