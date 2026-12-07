function rc4Encrypt(plaintext: string, key: string): string {
  const s = Array.from({ length: 256 }, (_, i) => i)
  let j = 0
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key.charCodeAt(i % key.length)) & 0xff
    ;[s[i], s[j]] = [s[j], s[i]]
  }
  let i = 0
  j = 0
  const result: number[] = []
  for (const ch of plaintext) {
    i = (i + 1) & 0xff
    j = (j + s[i]) & 0xff
    ;[s[i], s[j]] = [s[j], s[i]]
    const t = (s[i] + s[j]) & 0xff
    result.push(s[t] ^ ch.charCodeAt(0))
  }
  return String.fromCharCode(...result)
}

function leftRotate(x: number, n: number): number {
  n %= 32
  return ((x << n) | (x >>> (32 - n))) >>> 0
}

function getTj(j: number): number {
  return j < 16 ? 2043430169 : 2055708042
}

function ffJ(j: number, x: number, y: number, z: number): number {
  return j < 16 ? (x ^ y ^ z) >>> 0 : ((x & y) | (x & z) | (y & z)) >>> 0
}

function ggJ(j: number, x: number, y: number, z: number): number {
  return j < 16 ? (x ^ y ^ z) >>> 0 : ((x & y) | (~x & z)) >>> 0
}

class SM3 {
  private reg: number[] = []
  private chunk: number[] = []
  private size = 0

  constructor() {
    this.reset()
  }

  reset(): void {
    this.reg = [
      1937774191, 1226093241, 388252375, 3666478592,
      2842636476, 372324522, 3817729613, 2969243214,
    ]
    this.chunk = []
    this.size = 0
  }

  write(data: string | number[]): void {
    const a = typeof data === 'string' ? Array.from(data).map(c => c.charCodeAt(0)) : data
    this.size += a.length
    let f = 64 - this.chunk.length
    if (a.length < f) {
      this.chunk.push(...a)
    } else {
      this.chunk.push(...a.slice(0, f))
      while (this.chunk.length >= 64) {
        this.compress(this.chunk.slice(0, 64))
        this.chunk = a.slice(f, f + 64)
        f += 64
      }
    }
  }

  private fill(): void {
    const bitLength = 8 * this.size
    this.chunk.push(0x80)
    while ((this.chunk.length + 8) % 64 !== 0) {
      this.chunk.push(0)
    }
    const highBits = Math.floor(bitLength / 0x100000000)
    for (let i = 3; i >= 0; i--) {
      this.chunk.push((highBits >> (8 * i)) & 0xff)
    }
    for (let i = 3; i >= 0; i--) {
      this.chunk.push((bitLength >> (8 * i)) & 0xff)
    }
  }

  private compress(data: number[]): void {
    if (data.length < 64) throw new Error('compress: not enough data')
    const w: number[] = new Array(132).fill(0)
    for (let t = 0; t < 16; t++) {
      w[t] = ((data[4 * t] << 24) | (data[4 * t + 1] << 16) | (data[4 * t + 2] << 8) | data[4 * t + 3]) >>> 0
    }
    for (let j = 16; j < 68; j++) {
      const a = (w[j - 16] ^ w[j - 9] ^ leftRotate(w[j - 3], 15)) >>> 0
      const b = (a ^ leftRotate(a, 15) ^ leftRotate(a, 23)) >>> 0
      w[j] = (b ^ leftRotate(w[j - 13], 7) ^ w[j - 6]) >>> 0
    }
    for (let j = 0; j < 64; j++) {
      w[j + 68] = (w[j] ^ w[j + 4]) >>> 0
    }
    let [a, b, c, d, e, f, g, h] = this.reg
    for (let j = 0; j < 64; j++) {
      const ss1 = leftRotate((leftRotate(a, 12) + e + leftRotate(getTj(j), j)) >>> 0, 7)
      const ss2 = (ss1 ^ leftRotate(a, 12)) >>> 0
      const tt1 = (ffJ(j, a, b, c) + d + ss2 + w[j + 68]) >>> 0
      const tt2 = (ggJ(j, e, f, g) + h + ss1 + w[j]) >>> 0
      d = c
      c = leftRotate(b, 9)
      b = a
      a = tt1
      h = g
      g = leftRotate(f, 19)
      f = e
      e = (tt2 ^ leftRotate(tt2, 9) ^ leftRotate(tt2, 17)) >>> 0
    }
    this.reg[0] = (this.reg[0] ^ a) >>> 0
    this.reg[1] = (this.reg[1] ^ b) >>> 0
    this.reg[2] = (this.reg[2] ^ c) >>> 0
    this.reg[3] = (this.reg[3] ^ d) >>> 0
    this.reg[4] = (this.reg[4] ^ e) >>> 0
    this.reg[5] = (this.reg[5] ^ f) >>> 0
    this.reg[6] = (this.reg[6] ^ g) >>> 0
    this.reg[7] = (this.reg[7] ^ h) >>> 0
  }

  sum(data?: string | number[], outputFormat?: 'hex'): string | number[] {
    if (data !== undefined) {
      this.reset()
      this.write(data)
    }
    this.fill()
    for (let f = 0; f < this.chunk.length; f += 64) {
      this.compress(this.chunk.slice(f, f + 64))
    }
    if (outputFormat === 'hex') {
      const result = this.reg.map(val => val.toString(16).padStart(8, '0')).join('')
      this.reset()
      return result
    }
    const result: number[] = []
    for (const val of this.reg) {
      result.push((val >> 24) & 0xff)
      result.push((val >> 16) & 0xff)
      result.push((val >> 8) & 0xff)
      result.push(val & 0xff)
    }
    this.reset()
    return result
  }
}

function getLongInt(roundNum: number, longStr: string): number {
  roundNum = roundNum * 3
  const c1 = roundNum < longStr.length ? longStr.charCodeAt(roundNum) : 0
  const c2 = roundNum + 1 < longStr.length ? longStr.charCodeAt(roundNum + 1) : 0
  const c3 = roundNum + 2 < longStr.length ? longStr.charCodeAt(roundNum + 2) : 0
  return (c1 << 16) | (c2 << 8) | c3
}

function resultEncrypt(longStr: string, num: string = 's0'): string {
  const encodingTables: Record<string, string> = {
    s0: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=',
    s1: 'Dkdpgh4ZKsQB80/Mfvw36XI1R25+WUAlEi7NLboqYTOPuzmFjJnryx9HVGcaStCe=',
    s2: 'Dkdpgh4ZKsQB80/Mfvw36XI1R25-WUAlEi7NLboqYTOPuzmFjJnryx9HVGcaStCe=',
    s3: 'ckdp1h4ZKsUB80/Mfvw36XIgR25+WQAlEi7NLboqYTOPuzmFjJnryx9HVGDaStCe',
    s4: 'Dkdpgh2ZmsQB80/MfvV36XI1R45-WUAlEixNLwoqYTOPuzKFjJnry79HbGcaStCe',
  }
  const table = encodingTables[num]
  const masks = [16515072, 258048, 4032, 63]
  const shifts = [18, 12, 6, 0]
  let result = ''
  let roundNum = 0
  let longInt = getLongInt(roundNum, longStr)
  const totalChars = Math.ceil(longStr.length / 3 * 4)
  for (let i = 0; i < totalChars; i++) {
    if (Math.floor(i / 4) !== roundNum) {
      roundNum++
      longInt = getLongInt(roundNum, longStr)
    }
    const index = i % 4
    const charIndex = (longInt & masks[index]) >> shifts[index]
    result += table[charIndex]
  }
  return result
}

function generRandom(randomNum: number, option: number[]): number[] {
  const byte1 = randomNum & 255
  const byte2 = (randomNum >> 8) & 255
  return [
    (byte1 & 170) | (option[0] & 85),
    (byte1 & 85) | (option[0] & 170),
    (byte2 & 170) | (option[1] & 85),
    (byte2 & 85) | (option[1] & 170),
  ]
}

function generateRandomStr(): string {
  const randomValues = [0.123456789, 0.987654321, 0.555555555]
  const randomBytes: number[] = []
  randomBytes.push(...generRandom(Math.floor(randomValues[0] * 10000), [3, 45]))
  randomBytes.push(...generRandom(Math.floor(randomValues[1] * 10000), [1, 0]))
  randomBytes.push(...generRandom(Math.floor(randomValues[2] * 10000), [1, 5]))
  return String.fromCharCode(...randomBytes)
}

function generateRc4BbStr(
  urlSearchParams: string,
  userAgent: string,
  windowEnvStr: string,
  suffix: string = 'cus',
  argumentsList: number[] = [0, 1, 14],
): string {
  const sm3 = new SM3()
  const startTime = Date.now()

  const urlSearchParamsList = sm3.sum(sm3.sum(urlSearchParams + suffix) as number[], 'hex') as string
  const cus = sm3.sum(sm3.sum(suffix) as number[], 'hex') as string
  const uaKey = String.fromCharCode(0, 1, 14)
  const ua = sm3.sum(resultEncrypt(rc4Encrypt(userAgent, uaKey), 's3')) as number[]

  const endTime = startTime + 100

  const b: Record<number, number | number[] | string | boolean | Record<string, unknown>> = {
    8: 3,
    10: endTime,
    15: {
      aid: 6383,
      pageId: 110624,
      boe: false,
      ddrt: 7,
      paths: { include: Array.from({ length: 7 }, () => ({})), exclude: [] },
      track: { mode: 0, delay: 300, paths: [] },
      dump: true,
      rpU: 'hwj',
    },
    16: startTime,
    18: 44,
    19: [1, 0, 1, 5],
  }

  function splitToBytes(num: number): number[] {
    return [(num >> 24) & 255, (num >> 16) & 255, (num >> 8) & 255, num & 255]
  }

  const startTimeBytes = splitToBytes(startTime)
  b[20] = startTimeBytes[0]
  b[21] = startTimeBytes[1]
  b[22] = startTimeBytes[2]
  b[23] = startTimeBytes[3]
  b[24] = Math.floor(startTime / 256 / 256 / 256 / 256) & 255
  b[25] = Math.floor(startTime / 256 / 256 / 256 / 256 / 256) & 255

  const arg0Bytes = splitToBytes(argumentsList[0])
  b[26] = arg0Bytes[0]
  b[27] = arg0Bytes[1]
  b[28] = arg0Bytes[2]
  b[29] = arg0Bytes[3]
  b[30] = Math.floor(argumentsList[1] / 256) & 255
  b[31] = argumentsList[1] % 256
  const arg1Bytes = splitToBytes(argumentsList[1])
  b[32] = arg1Bytes[0]
  b[33] = arg1Bytes[1]
  const arg2Bytes = splitToBytes(argumentsList[2])
  b[34] = arg2Bytes[0]
  b[35] = arg2Bytes[1]
  b[36] = arg2Bytes[2]
  b[37] = arg2Bytes[3]

  const urlList = typeof urlSearchParamsList === 'string' ? Array.from(urlSearchParamsList).map(c => c.charCodeAt(0)) : []
  const cusList = typeof cus === 'string' ? Array.from(cus).map(c => c.charCodeAt(0)) : cus as number[]

  b[38] = urlList[21] || 0
  b[39] = urlList[22] || 0
  b[40] = cusList[21] || 0
  b[41] = cusList[22] || 0
  b[42] = ua[23] || 0
  b[43] = ua[24] || 0

  const endTimeBytes = splitToBytes(endTime)
  b[44] = endTimeBytes[0]
  b[45] = endTimeBytes[1]
  b[46] = endTimeBytes[2]
  b[47] = endTimeBytes[3]
  b[48] = b[8]
  b[49] = Math.floor(endTime / 256 / 256 / 256 / 256) & 255
  b[50] = Math.floor(endTime / 256 / 256 / 256 / 256 / 256) & 255

  const pageIdObj = b[15] as Record<string, unknown>
  b[51] = pageIdObj['pageId'] as number
  const pageIdBytes = splitToBytes(pageIdObj['pageId'] as number)
  b[52] = pageIdBytes[0]
  b[53] = pageIdBytes[1]
  b[54] = pageIdBytes[2]
  b[55] = pageIdBytes[3]
  b[56] = pageIdObj['aid'] as number
  b[57] = (pageIdObj['aid'] as number) & 255
  b[58] = ((pageIdObj['aid'] as number) >> 8) & 255
  b[59] = ((pageIdObj['aid'] as number) >> 16) & 255
  b[60] = ((pageIdObj['aid'] as number) >> 24) & 255

  const windowEnvList = Array.from(windowEnvStr).map(c => c.charCodeAt(0))
  b[64] = windowEnvList.length
  b[65] = windowEnvList.length & 255
  b[66] = (windowEnvList.length >> 8) & 255
  b[69] = 0
  b[70] = 0
  b[71] = 0

  b[72] = [
    b[18], b[20], b[26], b[30], b[38], b[40], b[42], b[21], b[27], b[31],
    b[35], b[39], b[41], b[43], b[22], b[28], b[32], b[36], b[23], b[29],
    b[33], b[37], b[44], b[45], b[46], b[47], b[48], b[49], b[50], b[24],
    b[25], b[52], b[53], b[54], b[55], b[57], b[58], b[59], b[60], b[65],
    b[66], b[70], b[71],
  ].reduce((a: number, x) => a ^ Number(x), 0)

  const bb: number[] = [
    b[18] as number, b[20] as number, b[52] as number, b[26] as number,
    b[30] as number, b[34] as number, b[58] as number, b[38] as number,
    b[40] as number, b[53] as number, b[42] as number, b[21] as number,
    b[27] as number, b[54] as number, b[55] as number, b[31] as number,
    b[35] as number, b[57] as number, b[39] as number, b[41] as number,
    b[43] as number, b[22] as number, b[28] as number, b[32] as number,
    b[60] as number, b[36] as number, b[23] as number, b[29] as number,
    b[33] as number, b[37] as number, b[44] as number, b[45] as number,
    b[59] as number, b[46] as number, b[47] as number, b[48] as number,
    b[49] as number, b[50] as number, b[24] as number, b[25] as number,
    b[65] as number, b[66] as number, b[70] as number, b[71] as number,
  ]
  bb.push(...windowEnvList)
  bb.push(b[72] as number)

  return rc4Encrypt(String.fromCharCode(...bb), String.fromCharCode(121))
}

export function abSign(urlSearchParams: string, userAgent: string): string {
  const windowEnvStr = '1920|1080|1920|1040|0|30|0|0|1872|92|1920|1040|1857|92|1|24|Win32'
  const randomStr = generateRandomStr()
  const rc4Str = generateRc4BbStr(urlSearchParams, userAgent, windowEnvStr)
  return resultEncrypt(randomStr + rc4Str, 's4') + '='
}
