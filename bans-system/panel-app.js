/* BedrockAC 管理面板 · 公共前端脚本（旧版 / 与新版 /v2 共用；UI 布局与样式在各自的 HTML 里） */
/* ── mp4-muxer 5.1.5 (MIT) · https://github.com/Vanilagy/mp4-muxer ── */
;(function () {
"use strict";
/* mp4-muxer 5.1.5 (MIT) — https://github.com/Vanilagy/mp4-muxer — 浏览器端 H.264 MP4 封装（离线面板内联，无外部依赖） */
var Mp4Muxer = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
  var __accessCheck = (obj, member, msg) => {
    if (!member.has(obj))
      throw TypeError("Cannot " + msg);
  };
  var __privateGet = (obj, member, getter) => {
    __accessCheck(obj, member, "read from private field");
    return getter ? getter.call(obj) : member.get(obj);
  };
  var __privateAdd = (obj, member, value) => {
    if (member.has(obj))
      throw TypeError("Cannot add the same private member more than once");
    member instanceof WeakSet ? member.add(obj) : member.set(obj, value);
  };
  var __privateSet = (obj, member, value, setter) => {
    __accessCheck(obj, member, "write to private field");
    setter ? setter.call(obj, value) : member.set(obj, value);
    return value;
  };
  var __privateWrapper = (obj, member, setter, getter) => ({
    set _(value) {
      __privateSet(obj, member, value, setter);
    },
    get _() {
      return __privateGet(obj, member, getter);
    }
  });
  var __privateMethod = (obj, member, method) => {
    __accessCheck(obj, member, "access private method");
    return method;
  };

  // src/index.ts
  var src_exports = {};
  __export(src_exports, {
    ArrayBufferTarget: () => ArrayBufferTarget,
    FileSystemWritableFileStreamTarget: () => FileSystemWritableFileStreamTarget,
    Muxer: () => Muxer,
    StreamTarget: () => StreamTarget
  });

  // src/misc.ts
  var bytes = new Uint8Array(8);
  var view = new DataView(bytes.buffer);
  var u8 = (value) => {
    return [(value % 256 + 256) % 256];
  };
  var u16 = (value) => {
    view.setUint16(0, value, false);
    return [bytes[0], bytes[1]];
  };
  var i16 = (value) => {
    view.setInt16(0, value, false);
    return [bytes[0], bytes[1]];
  };
  var u24 = (value) => {
    view.setUint32(0, value, false);
    return [bytes[1], bytes[2], bytes[3]];
  };
  var u32 = (value) => {
    view.setUint32(0, value, false);
    return [bytes[0], bytes[1], bytes[2], bytes[3]];
  };
  var i32 = (value) => {
    view.setInt32(0, value, false);
    return [bytes[0], bytes[1], bytes[2], bytes[3]];
  };
  var u64 = (value) => {
    view.setUint32(0, Math.floor(value / 2 ** 32), false);
    view.setUint32(4, value, false);
    return [bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7]];
  };
  var fixed_8_8 = (value) => {
    view.setInt16(0, 2 ** 8 * value, false);
    return [bytes[0], bytes[1]];
  };
  var fixed_16_16 = (value) => {
    view.setInt32(0, 2 ** 16 * value, false);
    return [bytes[0], bytes[1], bytes[2], bytes[3]];
  };
  var fixed_2_30 = (value) => {
    view.setInt32(0, 2 ** 30 * value, false);
    return [bytes[0], bytes[1], bytes[2], bytes[3]];
  };
  var ascii = (text, nullTerminated = false) => {
    let bytes2 = Array(text.length).fill(null).map((_, i) => text.charCodeAt(i));
    if (nullTerminated)
      bytes2.push(0);
    return bytes2;
  };
  var last = (arr) => {
    return arr && arr[arr.length - 1];
  };
  var lastPresentedSample = (samples) => {
    let result = void 0;
    for (let sample of samples) {
      if (!result || sample.presentationTimestamp > result.presentationTimestamp) {
        result = sample;
      }
    }
    return result;
  };
  var intoTimescale = (timeInSeconds, timescale, round = true) => {
    let value = timeInSeconds * timescale;
    return round ? Math.round(value) : value;
  };
  var rotationMatrix = (rotationInDegrees) => {
    let theta = rotationInDegrees * (Math.PI / 180);
    let cosTheta = Math.cos(theta);
    let sinTheta = Math.sin(theta);
    return [
      cosTheta,
      sinTheta,
      0,
      -sinTheta,
      cosTheta,
      0,
      0,
      0,
      1
    ];
  };
  var IDENTITY_MATRIX = rotationMatrix(0);
  var matrixToBytes = (matrix) => {
    return [
      fixed_16_16(matrix[0]),
      fixed_16_16(matrix[1]),
      fixed_2_30(matrix[2]),
      fixed_16_16(matrix[3]),
      fixed_16_16(matrix[4]),
      fixed_2_30(matrix[5]),
      fixed_16_16(matrix[6]),
      fixed_16_16(matrix[7]),
      fixed_2_30(matrix[8])
    ];
  };
  var deepClone = (x) => {
    if (!x)
      return x;
    if (typeof x !== "object")
      return x;
    if (Array.isArray(x))
      return x.map(deepClone);
    return Object.fromEntries(Object.entries(x).map(([key, value]) => [key, deepClone(value)]));
  };
  var isU32 = (value) => {
    return value >= 0 && value < 2 ** 32;
  };

  // src/box.ts
  var box = (type, contents, children) => ({
    type,
    contents: contents && new Uint8Array(contents.flat(10)),
    children
  });
  var fullBox = (type, version, flags, contents, children) => box(
    type,
    [u8(version), u24(flags), contents ?? []],
    children
  );
  var ftyp = (details) => {
    let minorVersion = 512;
    if (details.fragmented)
      return box("ftyp", [
        ascii("iso5"),
        // Major brand
        u32(minorVersion),
        // Minor version
        // Compatible brands
        ascii("iso5"),
        ascii("iso6"),
        ascii("mp41")
      ]);
    return box("ftyp", [
      ascii("isom"),
      // Major brand
      u32(minorVersion),
      // Minor version
      // Compatible brands
      ascii("isom"),
      details.holdsAvc ? ascii("avc1") : [],
      ascii("mp41")
    ]);
  };
  var mdat = (reserveLargeSize) => ({ type: "mdat", largeSize: reserveLargeSize });
  var free = (size) => ({ type: "free", size });
  var moov = (tracks, creationTime, fragmented = false) => box("moov", null, [
    mvhd(creationTime, tracks),
    ...tracks.map((x) => trak(x, creationTime)),
    fragmented ? mvex(tracks) : null
  ]);
  var mvhd = (creationTime, tracks) => {
    let duration = intoTimescale(Math.max(
      0,
      ...tracks.filter((x) => x.samples.length > 0).map((x) => {
        const lastSample = lastPresentedSample(x.samples);
        return lastSample.presentationTimestamp + lastSample.duration;
      })
    ), GLOBAL_TIMESCALE);
    let nextTrackId = Math.max(...tracks.map((x) => x.id)) + 1;
    let needsU64 = !isU32(creationTime) || !isU32(duration);
    let u32OrU64 = needsU64 ? u64 : u32;
    return fullBox("mvhd", +needsU64, 0, [
      u32OrU64(creationTime),
      // Creation time
      u32OrU64(creationTime),
      // Modification time
      u32(GLOBAL_TIMESCALE),
      // Timescale
      u32OrU64(duration),
      // Duration
      fixed_16_16(1),
      // Preferred rate
      fixed_8_8(1),
      // Preferred volume
      Array(10).fill(0),
      // Reserved
      matrixToBytes(IDENTITY_MATRIX),
      // Matrix
      Array(24).fill(0),
      // Pre-defined
      u32(nextTrackId)
      // Next track ID
    ]);
  };
  var trak = (track, creationTime) => box("trak", null, [
    tkhd(track, creationTime),
    mdia(track, creationTime)
  ]);
  var tkhd = (track, creationTime) => {
    let lastSample = lastPresentedSample(track.samples);
    let durationInGlobalTimescale = intoTimescale(
      lastSample ? lastSample.presentationTimestamp + lastSample.duration : 0,
      GLOBAL_TIMESCALE
    );
    let needsU64 = !isU32(creationTime) || !isU32(durationInGlobalTimescale);
    let u32OrU64 = needsU64 ? u64 : u32;
    let matrix;
    if (track.info.type === "video") {
      matrix = typeof track.info.rotation === "number" ? rotationMatrix(track.info.rotation) : track.info.rotation;
    } else {
      matrix = IDENTITY_MATRIX;
    }
    return fullBox("tkhd", +needsU64, 3, [
      u32OrU64(creationTime),
      // Creation time
      u32OrU64(creationTime),
      // Modification time
      u32(track.id),
      // Track ID
      u32(0),
      // Reserved
      u32OrU64(durationInGlobalTimescale),
      // Duration
      Array(8).fill(0),
      // Reserved
      u16(0),
      // Layer
      u16(0),
      // Alternate group
      fixed_8_8(track.info.type === "audio" ? 1 : 0),
      // Volume
      u16(0),
      // Reserved
      matrixToBytes(matrix),
      // Matrix
      fixed_16_16(track.info.type === "video" ? track.info.width : 0),
      // Track width
      fixed_16_16(track.info.type === "video" ? track.info.height : 0)
      // Track height
    ]);
  };
  var mdia = (track, creationTime) => box("mdia", null, [
    mdhd(track, creationTime),
    hdlr(track.info.type === "video" ? "vide" : "soun"),
    minf(track)
  ]);
  var mdhd = (track, creationTime) => {
    let lastSample = lastPresentedSample(track.samples);
    let localDuration = intoTimescale(
      lastSample ? lastSample.presentationTimestamp + lastSample.duration : 0,
      track.timescale
    );
    let needsU64 = !isU32(creationTime) || !isU32(localDuration);
    let u32OrU64 = needsU64 ? u64 : u32;
    return fullBox("mdhd", +needsU64, 0, [
      u32OrU64(creationTime),
      // Creation time
      u32OrU64(creationTime),
      // Modification time
      u32(track.timescale),
      // Timescale
      u32OrU64(localDuration),
      // Duration
      u16(21956),
      // Language ("und", undetermined)
      u16(0)
      // Quality
    ]);
  };
  var hdlr = (componentSubtype) => fullBox("hdlr", 0, 0, [
    ascii("mhlr"),
    // Component type
    ascii(componentSubtype),
    // Component subtype
    u32(0),
    // Component manufacturer
    u32(0),
    // Component flags
    u32(0),
    // Component flags mask
    ascii("mp4-muxer-hdlr", true)
    // Component name
  ]);
  var minf = (track) => box("minf", null, [
    track.info.type === "video" ? vmhd() : smhd(),
    dinf(),
    stbl(track)
  ]);
  var vmhd = () => fullBox("vmhd", 0, 1, [
    u16(0),
    // Graphics mode
    u16(0),
    // Opcolor R
    u16(0),
    // Opcolor G
    u16(0)
    // Opcolor B
  ]);
  var smhd = () => fullBox("smhd", 0, 0, [
    u16(0),
    // Balance
    u16(0)
    // Reserved
  ]);
  var dinf = () => box("dinf", null, [
    dref()
  ]);
  var dref = () => fullBox("dref", 0, 0, [
    u32(1)
    // Entry count
  ], [
    url()
  ]);
  var url = () => fullBox("url ", 0, 1);
  var stbl = (track) => {
    const needsCtts = track.compositionTimeOffsetTable.length > 1 || track.compositionTimeOffsetTable.some((x) => x.sampleCompositionTimeOffset !== 0);
    return box("stbl", null, [
      stsd(track),
      stts(track),
      stss(track),
      stsc(track),
      stsz(track),
      stco(track),
      needsCtts ? ctts(track) : null
    ]);
  };
  var stsd = (track) => fullBox("stsd", 0, 0, [
    u32(1)
    // Entry count
  ], [
    track.info.type === "video" ? videoSampleDescription(
      VIDEO_CODEC_TO_BOX_NAME[track.info.codec],
      track
    ) : soundSampleDescription(
      AUDIO_CODEC_TO_BOX_NAME[track.info.codec],
      track
    )
  ]);
  var videoSampleDescription = (compressionType, track) => box(compressionType, [
    Array(6).fill(0),
    // Reserved
    u16(1),
    // Data reference index
    u16(0),
    // Pre-defined
    u16(0),
    // Reserved
    Array(12).fill(0),
    // Pre-defined
    u16(track.info.width),
    // Width
    u16(track.info.height),
    // Height
    u32(4718592),
    // Horizontal resolution
    u32(4718592),
    // Vertical resolution
    u32(0),
    // Reserved
    u16(1),
    // Frame count
    Array(32).fill(0),
    // Compressor name
    u16(24),
    // Depth
    i16(65535)
    // Pre-defined
  ], [
    VIDEO_CODEC_TO_CONFIGURATION_BOX[track.info.codec](track),
    track.info.decoderConfig.colorSpace ? colr(track) : null
  ]);
  var COLOR_PRIMARIES_MAP = {
    "bt709": 1,
    // ITU-R BT.709
    "bt470bg": 5,
    // ITU-R BT.470BG
    "smpte170m": 6
    // ITU-R BT.601 525 - SMPTE 170M
  };
  var TRANSFER_CHARACTERISTICS_MAP = {
    "bt709": 1,
    // ITU-R BT.709
    "smpte170m": 6,
    // SMPTE 170M
    "iec61966-2-1": 13
    // IEC 61966-2-1
  };
  var MATRIX_COEFFICIENTS_MAP = {
    "rgb": 0,
    // Identity
    "bt709": 1,
    // ITU-R BT.709
    "bt470bg": 5,
    // ITU-R BT.470BG
    "smpte170m": 6
    // SMPTE 170M
  };
  var colr = (track) => box("colr", [
    ascii("nclx"),
    // Colour type
    u16(COLOR_PRIMARIES_MAP[track.info.decoderConfig.colorSpace.primaries]),
    // Colour primaries
    u16(TRANSFER_CHARACTERISTICS_MAP[track.info.decoderConfig.colorSpace.transfer]),
    // Transfer characteristics
    u16(MATRIX_COEFFICIENTS_MAP[track.info.decoderConfig.colorSpace.matrix]),
    // Matrix coefficients
    u8((track.info.decoderConfig.colorSpace.fullRange ? 1 : 0) << 7)
    // Full range flag
  ]);
  var avcC = (track) => track.info.decoderConfig && box("avcC", [
    // For AVC, description is an AVCDecoderConfigurationRecord, so nothing else to do here
    ...new Uint8Array(track.info.decoderConfig.description)
  ]);
  var hvcC = (track) => track.info.decoderConfig && box("hvcC", [
    // For HEVC, description is a HEVCDecoderConfigurationRecord, so nothing else to do here
    ...new Uint8Array(track.info.decoderConfig.description)
  ]);
  var vpcC = (track) => {
    if (!track.info.decoderConfig) {
      return null;
    }
    let decoderConfig = track.info.decoderConfig;
    if (!decoderConfig.colorSpace) {
      throw new Error(`'colorSpace' is required in the decoder config for VP9.`);
    }
    let parts = decoderConfig.codec.split(".");
    let profile = Number(parts[1]);
    let level = Number(parts[2]);
    let bitDepth = Number(parts[3]);
    let chromaSubsampling = 0;
    let thirdByte = (bitDepth << 4) + (chromaSubsampling << 1) + Number(decoderConfig.colorSpace.fullRange);
    let colourPrimaries = 2;
    let transferCharacteristics = 2;
    let matrixCoefficients = 2;
    return fullBox("vpcC", 1, 0, [
      u8(profile),
      // Profile
      u8(level),
      // Level
      u8(thirdByte),
      // Bit depth, chroma subsampling, full range
      u8(colourPrimaries),
      // Colour primaries
      u8(transferCharacteristics),
      // Transfer characteristics
      u8(matrixCoefficients),
      // Matrix coefficients
      u16(0)
      // Codec initialization data size
    ]);
  };
  var av1C = () => {
    let marker = 1;
    let version = 1;
    let firstByte = (marker << 7) + version;
    return box("av1C", [
      firstByte,
      0,
      0,
      0
    ]);
  };
  var soundSampleDescription = (compressionType, track) => box(compressionType, [
    Array(6).fill(0),
    // Reserved
    u16(1),
    // Data reference index
    u16(0),
    // Version
    u16(0),
    // Revision level
    u32(0),
    // Vendor
    u16(track.info.numberOfChannels),
    // Number of channels
    u16(16),
    // Sample size (bits)
    u16(0),
    // Compression ID
    u16(0),
    // Packet size
    fixed_16_16(track.info.sampleRate)
    // Sample rate
  ], [
    AUDIO_CODEC_TO_CONFIGURATION_BOX[track.info.codec](track)
  ]);
  var esds = (track) => {
    let description = new Uint8Array(track.info.decoderConfig.description);
    return fullBox("esds", 0, 0, [
      // https://stackoverflow.com/a/54803118
      u32(58753152),
      // TAG(3) = Object Descriptor ([2])
      u8(32 + description.byteLength),
      // length of this OD (which includes the next 2 tags)
      u16(1),
      // ES_ID = 1
      u8(0),
      // flags etc = 0
      u32(75530368),
      // TAG(4) = ES Descriptor ([2]) embedded in above OD
      u8(18 + description.byteLength),
      // length of this ESD
      u8(64),
      // MPEG-4 Audio
      u8(21),
      // stream type(6bits)=5 audio, flags(2bits)=1
      u24(0),
      // 24bit buffer size
      u32(130071),
      // max bitrate
      u32(130071),
      // avg bitrate
      u32(92307584),
      // TAG(5) = ASC ([2],[3]) embedded in above OD
      u8(description.byteLength),
      // length
      ...description,
      u32(109084800),
      // TAG(6)
      u8(1),
      // length
      u8(2)
      // data
    ]);
  };
  var dOps = (track) => {
    let preskip = 3840;
    let gain = 0;
    const description = track.info.decoderConfig?.description;
    if (description) {
      if (description.byteLength < 18) {
        throw new TypeError("Invalid decoder description provided for Opus; must be at least 18 bytes long.");
      }
      const view2 = ArrayBuffer.isView(description) ? new DataView(description.buffer, description.byteOffset, description.byteLength) : new DataView(description);
      preskip = view2.getUint16(10, true);
      gain = view2.getInt16(14, true);
    }
    return box("dOps", [
      u8(0),
      // Version
      u8(track.info.numberOfChannels),
      // OutputChannelCount
      u16(preskip),
      u32(track.info.sampleRate),
      // InputSampleRate
      fixed_8_8(gain),
      // OutputGain
      u8(0)
      // ChannelMappingFamily
    ]);
  };
  var stts = (track) => {
    return fullBox("stts", 0, 0, [
      u32(track.timeToSampleTable.length),
      // Number of entries
      track.timeToSampleTable.map((x) => [
        // Time-to-sample table
        u32(x.sampleCount),
        // Sample count
        u32(x.sampleDelta)
        // Sample duration
      ])
    ]);
  };
  var stss = (track) => {
    if (track.samples.every((x) => x.type === "key"))
      return null;
    let keySamples = [...track.samples.entries()].filter(([, sample]) => sample.type === "key");
    return fullBox("stss", 0, 0, [
      u32(keySamples.length),
      // Number of entries
      keySamples.map(([index]) => u32(index + 1))
      // Sync sample table
    ]);
  };
  var stsc = (track) => {
    return fullBox("stsc", 0, 0, [
      u32(track.compactlyCodedChunkTable.length),
      // Number of entries
      track.compactlyCodedChunkTable.map((x) => [
        // Sample-to-chunk table
        u32(x.firstChunk),
        // First chunk
        u32(x.samplesPerChunk),
        // Samples per chunk
        u32(1)
        // Sample description index
      ])
    ]);
  };
  var stsz = (track) => fullBox("stsz", 0, 0, [
    u32(0),
    // Sample size (0 means non-constant size)
    u32(track.samples.length),
    // Number of entries
    track.samples.map((x) => u32(x.size))
    // Sample size table
  ]);
  var stco = (track) => {
    if (track.finalizedChunks.length > 0 && last(track.finalizedChunks).offset >= 2 ** 32) {
      return fullBox("co64", 0, 0, [
        u32(track.finalizedChunks.length),
        // Number of entries
        track.finalizedChunks.map((x) => u64(x.offset))
        // Chunk offset table
      ]);
    }
    return fullBox("stco", 0, 0, [
      u32(track.finalizedChunks.length),
      // Number of entries
      track.finalizedChunks.map((x) => u32(x.offset))
      // Chunk offset table
    ]);
  };
  var ctts = (track) => {
    return fullBox("ctts", 0, 0, [
      u32(track.compositionTimeOffsetTable.length),
      // Number of entries
      track.compositionTimeOffsetTable.map((x) => [
        // Time-to-sample table
        u32(x.sampleCount),
        // Sample count
        u32(x.sampleCompositionTimeOffset)
        // Sample offset
      ])
    ]);
  };
  var mvex = (tracks) => {
    return box("mvex", null, tracks.map(trex));
  };
  var trex = (track) => {
    return fullBox("trex", 0, 0, [
      u32(track.id),
      // Track ID
      u32(1),
      // Default sample description index
      u32(0),
      // Default sample duration
      u32(0),
      // Default sample size
      u32(0)
      // Default sample flags
    ]);
  };
  var moof = (sequenceNumber, tracks) => {
    return box("moof", null, [
      mfhd(sequenceNumber),
      ...tracks.map(traf)
    ]);
  };
  var mfhd = (sequenceNumber) => {
    return fullBox("mfhd", 0, 0, [
      u32(sequenceNumber)
      // Sequence number
    ]);
  };
  var fragmentSampleFlags = (sample) => {
    let byte1 = 0;
    let byte2 = 0;
    let byte3 = 0;
    let byte4 = 0;
    let sampleIsDifferenceSample = sample.type === "delta";
    byte2 |= +sampleIsDifferenceSample;
    if (sampleIsDifferenceSample) {
      byte1 |= 1;
    } else {
      byte1 |= 2;
    }
    return byte1 << 24 | byte2 << 16 | byte3 << 8 | byte4;
  };
  var traf = (track) => {
    return box("traf", null, [
      tfhd(track),
      tfdt(track),
      trun(track)
    ]);
  };
  var tfhd = (track) => {
    let tfFlags = 0;
    tfFlags |= 8;
    tfFlags |= 16;
    tfFlags |= 32;
    tfFlags |= 131072;
    let referenceSample = track.currentChunk.samples[1] ?? track.currentChunk.samples[0];
    let referenceSampleInfo = {
      duration: referenceSample.timescaleUnitsToNextSample,
      size: referenceSample.size,
      flags: fragmentSampleFlags(referenceSample)
    };
    return fullBox("tfhd", 0, tfFlags, [
      u32(track.id),
      // Track ID
      u32(referenceSampleInfo.duration),
      // Default sample duration
      u32(referenceSampleInfo.size),
      // Default sample size
      u32(referenceSampleInfo.flags)
      // Default sample flags
    ]);
  };
  var tfdt = (track) => {
    return fullBox("tfdt", 1, 0, [
      u64(intoTimescale(track.currentChunk.startTimestamp, track.timescale))
      // Base Media Decode Time
    ]);
  };
  var trun = (track) => {
    let allSampleDurations = track.currentChunk.samples.map((x) => x.timescaleUnitsToNextSample);
    let allSampleSizes = track.currentChunk.samples.map((x) => x.size);
    let allSampleFlags = track.currentChunk.samples.map(fragmentSampleFlags);
    let allSampleCompositionTimeOffsets = track.currentChunk.samples.map((x) => intoTimescale(x.presentationTimestamp - x.decodeTimestamp, track.timescale));
    let uniqueSampleDurations = new Set(allSampleDurations);
    let uniqueSampleSizes = new Set(allSampleSizes);
    let uniqueSampleFlags = new Set(allSampleFlags);
    let uniqueSampleCompositionTimeOffsets = new Set(allSampleCompositionTimeOffsets);
    let firstSampleFlagsPresent = uniqueSampleFlags.size === 2 && allSampleFlags[0] !== allSampleFlags[1];
    let sampleDurationPresent = uniqueSampleDurations.size > 1;
    let sampleSizePresent = uniqueSampleSizes.size > 1;
    let sampleFlagsPresent = !firstSampleFlagsPresent && uniqueSampleFlags.size > 1;
    let sampleCompositionTimeOffsetsPresent = uniqueSampleCompositionTimeOffsets.size > 1 || [...uniqueSampleCompositionTimeOffsets].some((x) => x !== 0);
    let flags = 0;
    flags |= 1;
    flags |= 4 * +firstSampleFlagsPresent;
    flags |= 256 * +sampleDurationPresent;
    flags |= 512 * +sampleSizePresent;
    flags |= 1024 * +sampleFlagsPresent;
    flags |= 2048 * +sampleCompositionTimeOffsetsPresent;
    return fullBox("trun", 1, flags, [
      u32(track.currentChunk.samples.length),
      // Sample count
      u32(track.currentChunk.offset - track.currentChunk.moofOffset || 0),
      // Data offset
      firstSampleFlagsPresent ? u32(allSampleFlags[0]) : [],
      track.currentChunk.samples.map((_, i) => [
        sampleDurationPresent ? u32(allSampleDurations[i]) : [],
        // Sample duration
        sampleSizePresent ? u32(allSampleSizes[i]) : [],
        // Sample size
        sampleFlagsPresent ? u32(allSampleFlags[i]) : [],
        // Sample flags
        // Sample composition time offsets
        sampleCompositionTimeOffsetsPresent ? i32(allSampleCompositionTimeOffsets[i]) : []
      ])
    ]);
  };
  var mfra = (tracks) => {
    return box("mfra", null, [
      ...tracks.map(tfra),
      mfro()
    ]);
  };
  var tfra = (track, trackIndex) => {
    let version = 1;
    return fullBox("tfra", version, 0, [
      u32(track.id),
      // Track ID
      u32(63),
      // This specifies that traf number, trun number and sample number are 32-bit ints
      u32(track.finalizedChunks.length),
      // Number of entries
      track.finalizedChunks.map((chunk) => [
        u64(intoTimescale(chunk.startTimestamp, track.timescale)),
        // Time
        u64(chunk.moofOffset),
        // moof offset
        u32(trackIndex + 1),
        // traf number
        u32(1),
        // trun number
        u32(1)
        // Sample number
      ])
    ]);
  };
  var mfro = () => {
    return fullBox("mfro", 0, 0, [
      // This value needs to be overwritten manually from the outside, where the actual size of the enclosing mfra box
      // is known
      u32(0)
      // Size
    ]);
  };
  var VIDEO_CODEC_TO_BOX_NAME = {
    "avc": "avc1",
    "hevc": "hvc1",
    "vp9": "vp09",
    "av1": "av01"
  };
  var VIDEO_CODEC_TO_CONFIGURATION_BOX = {
    "avc": avcC,
    "hevc": hvcC,
    "vp9": vpcC,
    "av1": av1C
  };
  var AUDIO_CODEC_TO_BOX_NAME = {
    "aac": "mp4a",
    "opus": "Opus"
  };
  var AUDIO_CODEC_TO_CONFIGURATION_BOX = {
    "aac": esds,
    "opus": dOps
  };

  // src/target.ts
  var isTarget = Symbol("isTarget");
  var Target = class {
  };
  isTarget;
  var ArrayBufferTarget = class extends Target {
    constructor() {
      super(...arguments);
      this.buffer = null;
    }
  };
  var StreamTarget = class extends Target {
    constructor(options) {
      super();
      this.options = options;
      if (typeof options !== "object") {
        throw new TypeError("StreamTarget requires an options object to be passed to its constructor.");
      }
      if (options.onData) {
        if (typeof options.onData !== "function") {
          throw new TypeError("options.onData, when provided, must be a function.");
        }
        if (options.onData.length < 2) {
          throw new TypeError(
            "options.onData, when provided, must be a function that takes in at least two arguments (data and position). Ignoring the position argument, which specifies the byte offset at which the data is to be written, can lead to broken outputs."
          );
        }
      }
      if (options.chunked !== void 0 && typeof options.chunked !== "boolean") {
        throw new TypeError("options.chunked, when provided, must be a boolean.");
      }
      if (options.chunkSize !== void 0 && (!Number.isInteger(options.chunkSize) || options.chunkSize <= 0)) {
        throw new TypeError("options.chunkSize, when provided, must be a positive integer.");
      }
    }
  };
  var FileSystemWritableFileStreamTarget = class extends Target {
    constructor(stream, options) {
      super();
      this.stream = stream;
      this.options = options;
      if (!(stream instanceof FileSystemWritableFileStream)) {
        throw new TypeError("FileSystemWritableFileStreamTarget requires a FileSystemWritableFileStream instance.");
      }
      if (options !== void 0 && typeof options !== "object") {
        throw new TypeError("FileSystemWritableFileStreamTarget's options, when provided, must be an object.");
      }
      if (options) {
        if (options.chunkSize !== void 0 && (!Number.isInteger(options.chunkSize) || options.chunkSize <= 0)) {
          throw new TypeError("options.chunkSize, when provided, must be a positive integer");
        }
      }
    }
  };

  // src/writer.ts
  var _helper, _helperView;
  var Writer = class {
    constructor() {
      this.pos = 0;
      __privateAdd(this, _helper, new Uint8Array(8));
      __privateAdd(this, _helperView, new DataView(__privateGet(this, _helper).buffer));
      /**
       * Stores the position from the start of the file to where boxes elements have been written. This is used to
       * rewrite/edit elements that were already added before, and to measure sizes of things.
       */
      this.offsets = /* @__PURE__ */ new WeakMap();
    }
    /** Sets the current position for future writes to a new one. */
    seek(newPos) {
      this.pos = newPos;
    }
    writeU32(value) {
      __privateGet(this, _helperView).setUint32(0, value, false);
      this.write(__privateGet(this, _helper).subarray(0, 4));
    }
    writeU64(value) {
      __privateGet(this, _helperView).setUint32(0, Math.floor(value / 2 ** 32), false);
      __privateGet(this, _helperView).setUint32(4, value, false);
      this.write(__privateGet(this, _helper).subarray(0, 8));
    }
    writeAscii(text) {
      for (let i = 0; i < text.length; i++) {
        __privateGet(this, _helperView).setUint8(i % 8, text.charCodeAt(i));
        if (i % 8 === 7)
          this.write(__privateGet(this, _helper));
      }
      if (text.length % 8 !== 0) {
        this.write(__privateGet(this, _helper).subarray(0, text.length % 8));
      }
    }
    writeBox(box2) {
      this.offsets.set(box2, this.pos);
      if (box2.contents && !box2.children) {
        this.writeBoxHeader(box2, box2.size ?? box2.contents.byteLength + 8);
        this.write(box2.contents);
      } else {
        let startPos = this.pos;
        this.writeBoxHeader(box2, 0);
        if (box2.contents)
          this.write(box2.contents);
        if (box2.children) {
          for (let child of box2.children)
            if (child)
              this.writeBox(child);
        }
        let endPos = this.pos;
        let size = box2.size ?? endPos - startPos;
        this.seek(startPos);
        this.writeBoxHeader(box2, size);
        this.seek(endPos);
      }
    }
    writeBoxHeader(box2, size) {
      this.writeU32(box2.largeSize ? 1 : size);
      this.writeAscii(box2.type);
      if (box2.largeSize)
        this.writeU64(size);
    }
    measureBoxHeader(box2) {
      return 8 + (box2.largeSize ? 8 : 0);
    }
    patchBox(box2) {
      let endPos = this.pos;
      this.seek(this.offsets.get(box2));
      this.writeBox(box2);
      this.seek(endPos);
    }
    measureBox(box2) {
      if (box2.contents && !box2.children) {
        let headerSize = this.measureBoxHeader(box2);
        return headerSize + box2.contents.byteLength;
      } else {
        let result = this.measureBoxHeader(box2);
        if (box2.contents)
          result += box2.contents.byteLength;
        if (box2.children) {
          for (let child of box2.children)
            if (child)
              result += this.measureBox(child);
        }
        return result;
      }
    }
  };
  _helper = new WeakMap();
  _helperView = new WeakMap();
  var _target, _buffer, _bytes, _maxPos, _ensureSize, ensureSize_fn;
  var ArrayBufferTargetWriter = class extends Writer {
    constructor(target) {
      super();
      __privateAdd(this, _ensureSize);
      __privateAdd(this, _target, void 0);
      __privateAdd(this, _buffer, new ArrayBuffer(2 ** 16));
      __privateAdd(this, _bytes, new Uint8Array(__privateGet(this, _buffer)));
      __privateAdd(this, _maxPos, 0);
      __privateSet(this, _target, target);
    }
    write(data) {
      __privateMethod(this, _ensureSize, ensureSize_fn).call(this, this.pos + data.byteLength);
      __privateGet(this, _bytes).set(data, this.pos);
      this.pos += data.byteLength;
      __privateSet(this, _maxPos, Math.max(__privateGet(this, _maxPos), this.pos));
    }
    finalize() {
      __privateMethod(this, _ensureSize, ensureSize_fn).call(this, this.pos);
      __privateGet(this, _target).buffer = __privateGet(this, _buffer).slice(0, Math.max(__privateGet(this, _maxPos), this.pos));
    }
  };
  _target = new WeakMap();
  _buffer = new WeakMap();
  _bytes = new WeakMap();
  _maxPos = new WeakMap();
  _ensureSize = new WeakSet();
  ensureSize_fn = function(size) {
    let newLength = __privateGet(this, _buffer).byteLength;
    while (newLength < size)
      newLength *= 2;
    if (newLength === __privateGet(this, _buffer).byteLength)
      return;
    let newBuffer = new ArrayBuffer(newLength);
    let newBytes = new Uint8Array(newBuffer);
    newBytes.set(__privateGet(this, _bytes), 0);
    __privateSet(this, _buffer, newBuffer);
    __privateSet(this, _bytes, newBytes);
  };
  var _target2, _sections;
  var StreamTargetWriter = class extends Writer {
    constructor(target) {
      super();
      __privateAdd(this, _target2, void 0);
      __privateAdd(this, _sections, []);
      __privateSet(this, _target2, target);
    }
    write(data) {
      __privateGet(this, _sections).push({
        data: data.slice(),
        start: this.pos
      });
      this.pos += data.byteLength;
    }
    flush() {
      if (__privateGet(this, _sections).length === 0)
        return;
      let chunks = [];
      let sorted = [...__privateGet(this, _sections)].sort((a, b) => a.start - b.start);
      chunks.push({
        start: sorted[0].start,
        size: sorted[0].data.byteLength
      });
      for (let i = 1; i < sorted.length; i++) {
        let lastChunk = chunks[chunks.length - 1];
        let section = sorted[i];
        if (section.start <= lastChunk.start + lastChunk.size) {
          lastChunk.size = Math.max(lastChunk.size, section.start + section.data.byteLength - lastChunk.start);
        } else {
          chunks.push({
            start: section.start,
            size: section.data.byteLength
          });
        }
      }
      for (let chunk of chunks) {
        chunk.data = new Uint8Array(chunk.size);
        for (let section of __privateGet(this, _sections)) {
          if (chunk.start <= section.start && section.start < chunk.start + chunk.size) {
            chunk.data.set(section.data, section.start - chunk.start);
          }
        }
        __privateGet(this, _target2).options.onData?.(chunk.data, chunk.start);
      }
      __privateGet(this, _sections).length = 0;
    }
    finalize() {
    }
  };
  _target2 = new WeakMap();
  _sections = new WeakMap();
  var DEFAULT_CHUNK_SIZE = 2 ** 24;
  var MAX_CHUNKS_AT_ONCE = 2;
  var _target3, _chunkSize, _chunks, _writeDataIntoChunks, writeDataIntoChunks_fn, _insertSectionIntoChunk, insertSectionIntoChunk_fn, _createChunk, createChunk_fn, _flushChunks, flushChunks_fn;
  var ChunkedStreamTargetWriter = class extends Writer {
    constructor(target) {
      super();
      __privateAdd(this, _writeDataIntoChunks);
      __privateAdd(this, _insertSectionIntoChunk);
      __privateAdd(this, _createChunk);
      __privateAdd(this, _flushChunks);
      __privateAdd(this, _target3, void 0);
      __privateAdd(this, _chunkSize, void 0);
      /**
       * The data is divided up into fixed-size chunks, whose contents are first filled in RAM and then flushed out.
       * A chunk is flushed if all of its contents have been written.
       */
      __privateAdd(this, _chunks, []);
      __privateSet(this, _target3, target);
      __privateSet(this, _chunkSize, target.options?.chunkSize ?? DEFAULT_CHUNK_SIZE);
      if (!Number.isInteger(__privateGet(this, _chunkSize)) || __privateGet(this, _chunkSize) < 2 ** 10) {
        throw new Error("Invalid StreamTarget options: chunkSize must be an integer not smaller than 1024.");
      }
    }
    write(data) {
      __privateMethod(this, _writeDataIntoChunks, writeDataIntoChunks_fn).call(this, data, this.pos);
      __privateMethod(this, _flushChunks, flushChunks_fn).call(this);
      this.pos += data.byteLength;
    }
    finalize() {
      __privateMethod(this, _flushChunks, flushChunks_fn).call(this, true);
    }
  };
  _target3 = new WeakMap();
  _chunkSize = new WeakMap();
  _chunks = new WeakMap();
  _writeDataIntoChunks = new WeakSet();
  writeDataIntoChunks_fn = function(data, position) {
    let chunkIndex = __privateGet(this, _chunks).findIndex((x) => x.start <= position && position < x.start + __privateGet(this, _chunkSize));
    if (chunkIndex === -1)
      chunkIndex = __privateMethod(this, _createChunk, createChunk_fn).call(this, position);
    let chunk = __privateGet(this, _chunks)[chunkIndex];
    let relativePosition = position - chunk.start;
    let toWrite = data.subarray(0, Math.min(__privateGet(this, _chunkSize) - relativePosition, data.byteLength));
    chunk.data.set(toWrite, relativePosition);
    let section = {
      start: relativePosition,
      end: relativePosition + toWrite.byteLength
    };
    __privateMethod(this, _insertSectionIntoChunk, insertSectionIntoChunk_fn).call(this, chunk, section);
    if (chunk.written[0].start === 0 && chunk.written[0].end === __privateGet(this, _chunkSize)) {
      chunk.shouldFlush = true;
    }
    if (__privateGet(this, _chunks).length > MAX_CHUNKS_AT_ONCE) {
      for (let i = 0; i < __privateGet(this, _chunks).length - 1; i++) {
        __privateGet(this, _chunks)[i].shouldFlush = true;
      }
      __privateMethod(this, _flushChunks, flushChunks_fn).call(this);
    }
    if (toWrite.byteLength < data.byteLength) {
      __privateMethod(this, _writeDataIntoChunks, writeDataIntoChunks_fn).call(this, data.subarray(toWrite.byteLength), position + toWrite.byteLength);
    }
  };
  _insertSectionIntoChunk = new WeakSet();
  insertSectionIntoChunk_fn = function(chunk, section) {
    let low = 0;
    let high = chunk.written.length - 1;
    let index = -1;
    while (low <= high) {
      let mid = Math.floor(low + (high - low + 1) / 2);
      if (chunk.written[mid].start <= section.start) {
        low = mid + 1;
        index = mid;
      } else {
        high = mid - 1;
      }
    }
    chunk.written.splice(index + 1, 0, section);
    if (index === -1 || chunk.written[index].end < section.start)
      index++;
    while (index < chunk.written.length - 1 && chunk.written[index].end >= chunk.written[index + 1].start) {
      chunk.written[index].end = Math.max(chunk.written[index].end, chunk.written[index + 1].end);
      chunk.written.splice(index + 1, 1);
    }
  };
  _createChunk = new WeakSet();
  createChunk_fn = function(includesPosition) {
    let start = Math.floor(includesPosition / __privateGet(this, _chunkSize)) * __privateGet(this, _chunkSize);
    let chunk = {
      start,
      data: new Uint8Array(__privateGet(this, _chunkSize)),
      written: [],
      shouldFlush: false
    };
    __privateGet(this, _chunks).push(chunk);
    __privateGet(this, _chunks).sort((a, b) => a.start - b.start);
    return __privateGet(this, _chunks).indexOf(chunk);
  };
  _flushChunks = new WeakSet();
  flushChunks_fn = function(force = false) {
    for (let i = 0; i < __privateGet(this, _chunks).length; i++) {
      let chunk = __privateGet(this, _chunks)[i];
      if (!chunk.shouldFlush && !force)
        continue;
      for (let section of chunk.written) {
        __privateGet(this, _target3).options.onData?.(
          chunk.data.subarray(section.start, section.end),
          chunk.start + section.start
        );
      }
      __privateGet(this, _chunks).splice(i--, 1);
    }
  };
  var FileSystemWritableFileStreamTargetWriter = class extends ChunkedStreamTargetWriter {
    constructor(target) {
      super(new StreamTarget({
        onData: (data, position) => target.stream.write({
          type: "write",
          data,
          position
        }),
        chunkSize: target.options?.chunkSize
      }));
    }
  };

  // src/muxer.ts
  var GLOBAL_TIMESCALE = 1e3;
  var SUPPORTED_VIDEO_CODECS = ["avc", "hevc", "vp9", "av1"];
  var SUPPORTED_AUDIO_CODECS = ["aac", "opus"];
  var TIMESTAMP_OFFSET = 2082844800;
  var FIRST_TIMESTAMP_BEHAVIORS = ["strict", "offset", "cross-track-offset"];
  var _options, _writer, _ftypSize, _mdat, _videoTrack, _audioTrack, _creationTime, _finalizedChunks, _nextFragmentNumber, _videoSampleQueue, _audioSampleQueue, _finalized, _validateOptions, validateOptions_fn, _writeHeader, writeHeader_fn, _computeMoovSizeUpperBound, computeMoovSizeUpperBound_fn, _prepareTracks, prepareTracks_fn, _generateMpeg4AudioSpecificConfig, generateMpeg4AudioSpecificConfig_fn, _createSampleForTrack, createSampleForTrack_fn, _addSampleToTrack, addSampleToTrack_fn, _validateTimestamp, validateTimestamp_fn, _finalizeCurrentChunk, finalizeCurrentChunk_fn, _finalizeFragment, finalizeFragment_fn, _maybeFlushStreamingTargetWriter, maybeFlushStreamingTargetWriter_fn, _ensureNotFinalized, ensureNotFinalized_fn;
  var Muxer = class {
    constructor(options) {
      __privateAdd(this, _validateOptions);
      __privateAdd(this, _writeHeader);
      __privateAdd(this, _computeMoovSizeUpperBound);
      __privateAdd(this, _prepareTracks);
      // https://wiki.multimedia.cx/index.php/MPEG-4_Audio
      __privateAdd(this, _generateMpeg4AudioSpecificConfig);
      __privateAdd(this, _createSampleForTrack);
      __privateAdd(this, _addSampleToTrack);
      __privateAdd(this, _validateTimestamp);
      __privateAdd(this, _finalizeCurrentChunk);
      __privateAdd(this, _finalizeFragment);
      __privateAdd(this, _maybeFlushStreamingTargetWriter);
      __privateAdd(this, _ensureNotFinalized);
      __privateAdd(this, _options, void 0);
      __privateAdd(this, _writer, void 0);
      __privateAdd(this, _ftypSize, void 0);
      __privateAdd(this, _mdat, void 0);
      __privateAdd(this, _videoTrack, null);
      __privateAdd(this, _audioTrack, null);
      __privateAdd(this, _creationTime, Math.floor(Date.now() / 1e3) + TIMESTAMP_OFFSET);
      __privateAdd(this, _finalizedChunks, []);
      // Fields for fragmented MP4:
      __privateAdd(this, _nextFragmentNumber, 1);
      __privateAdd(this, _videoSampleQueue, []);
      __privateAdd(this, _audioSampleQueue, []);
      __privateAdd(this, _finalized, false);
      __privateMethod(this, _validateOptions, validateOptions_fn).call(this, options);
      options.video = deepClone(options.video);
      options.audio = deepClone(options.audio);
      options.fastStart = deepClone(options.fastStart);
      this.target = options.target;
      __privateSet(this, _options, {
        firstTimestampBehavior: "strict",
        ...options
      });
      if (options.target instanceof ArrayBufferTarget) {
        __privateSet(this, _writer, new ArrayBufferTargetWriter(options.target));
      } else if (options.target instanceof StreamTarget) {
        __privateSet(this, _writer, options.target.options?.chunked ? new ChunkedStreamTargetWriter(options.target) : new StreamTargetWriter(options.target));
      } else if (options.target instanceof FileSystemWritableFileStreamTarget) {
        __privateSet(this, _writer, new FileSystemWritableFileStreamTargetWriter(options.target));
      } else {
        throw new Error(`Invalid target: ${options.target}`);
      }
      __privateMethod(this, _prepareTracks, prepareTracks_fn).call(this);
      __privateMethod(this, _writeHeader, writeHeader_fn).call(this);
    }
    addVideoChunk(sample, meta, timestamp, compositionTimeOffset) {
      if (!(sample instanceof EncodedVideoChunk)) {
        throw new TypeError("addVideoChunk's first argument (sample) must be of type EncodedVideoChunk.");
      }
      if (meta && typeof meta !== "object") {
        throw new TypeError("addVideoChunk's second argument (meta), when provided, must be an object.");
      }
      if (timestamp !== void 0 && (!Number.isFinite(timestamp) || timestamp < 0)) {
        throw new TypeError(
          "addVideoChunk's third argument (timestamp), when provided, must be a non-negative real number."
        );
      }
      if (compositionTimeOffset !== void 0 && !Number.isFinite(compositionTimeOffset)) {
        throw new TypeError(
          "addVideoChunk's fourth argument (compositionTimeOffset), when provided, must be a real number."
        );
      }
      let data = new Uint8Array(sample.byteLength);
      sample.copyTo(data);
      this.addVideoChunkRaw(
        data,
        sample.type,
        timestamp ?? sample.timestamp,
        sample.duration,
        meta,
        compositionTimeOffset
      );
    }
    addVideoChunkRaw(data, type, timestamp, duration, meta, compositionTimeOffset) {
      if (!(data instanceof Uint8Array)) {
        throw new TypeError("addVideoChunkRaw's first argument (data) must be an instance of Uint8Array.");
      }
      if (type !== "key" && type !== "delta") {
        throw new TypeError("addVideoChunkRaw's second argument (type) must be either 'key' or 'delta'.");
      }
      if (!Number.isFinite(timestamp) || timestamp < 0) {
        throw new TypeError("addVideoChunkRaw's third argument (timestamp) must be a non-negative real number.");
      }
      if (!Number.isFinite(duration) || duration < 0) {
        throw new TypeError("addVideoChunkRaw's fourth argument (duration) must be a non-negative real number.");
      }
      if (meta && typeof meta !== "object") {
        throw new TypeError("addVideoChunkRaw's fifth argument (meta), when provided, must be an object.");
      }
      if (compositionTimeOffset !== void 0 && !Number.isFinite(compositionTimeOffset)) {
        throw new TypeError(
          "addVideoChunkRaw's sixth argument (compositionTimeOffset), when provided, must be a real number."
        );
      }
      __privateMethod(this, _ensureNotFinalized, ensureNotFinalized_fn).call(this);
      if (!__privateGet(this, _options).video)
        throw new Error("No video track declared.");
      if (typeof __privateGet(this, _options).fastStart === "object" && __privateGet(this, _videoTrack).samples.length === __privateGet(this, _options).fastStart.expectedVideoChunks) {
        throw new Error(`Cannot add more video chunks than specified in 'fastStart' (${__privateGet(this, _options).fastStart.expectedVideoChunks}).`);
      }
      let videoSample = __privateMethod(this, _createSampleForTrack, createSampleForTrack_fn).call(this, __privateGet(this, _videoTrack), data, type, timestamp, duration, meta, compositionTimeOffset);
      if (__privateGet(this, _options).fastStart === "fragmented" && __privateGet(this, _audioTrack)) {
        while (__privateGet(this, _audioSampleQueue).length > 0 && __privateGet(this, _audioSampleQueue)[0].decodeTimestamp <= videoSample.decodeTimestamp) {
          let audioSample = __privateGet(this, _audioSampleQueue).shift();
          __privateMethod(this, _addSampleToTrack, addSampleToTrack_fn).call(this, __privateGet(this, _audioTrack), audioSample);
        }
        if (videoSample.decodeTimestamp <= __privateGet(this, _audioTrack).lastDecodeTimestamp) {
          __privateMethod(this, _addSampleToTrack, addSampleToTrack_fn).call(this, __privateGet(this, _videoTrack), videoSample);
        } else {
          __privateGet(this, _videoSampleQueue).push(videoSample);
        }
      } else {
        __privateMethod(this, _addSampleToTrack, addSampleToTrack_fn).call(this, __privateGet(this, _videoTrack), videoSample);
      }
    }
    addAudioChunk(sample, meta, timestamp) {
      if (!(sample instanceof EncodedAudioChunk)) {
        throw new TypeError("addAudioChunk's first argument (sample) must be of type EncodedAudioChunk.");
      }
      if (meta && typeof meta !== "object") {
        throw new TypeError("addAudioChunk's second argument (meta), when provided, must be an object.");
      }
      if (timestamp !== void 0 && (!Number.isFinite(timestamp) || timestamp < 0)) {
        throw new TypeError(
          "addAudioChunk's third argument (timestamp), when provided, must be a non-negative real number."
        );
      }
      let data = new Uint8Array(sample.byteLength);
      sample.copyTo(data);
      this.addAudioChunkRaw(data, sample.type, timestamp ?? sample.timestamp, sample.duration, meta);
    }
    addAudioChunkRaw(data, type, timestamp, duration, meta) {
      if (!(data instanceof Uint8Array)) {
        throw new TypeError("addAudioChunkRaw's first argument (data) must be an instance of Uint8Array.");
      }
      if (type !== "key" && type !== "delta") {
        throw new TypeError("addAudioChunkRaw's second argument (type) must be either 'key' or 'delta'.");
      }
      if (!Number.isFinite(timestamp) || timestamp < 0) {
        throw new TypeError("addAudioChunkRaw's third argument (timestamp) must be a non-negative real number.");
      }
      if (!Number.isFinite(duration) || duration < 0) {
        throw new TypeError("addAudioChunkRaw's fourth argument (duration) must be a non-negative real number.");
      }
      if (meta && typeof meta !== "object") {
        throw new TypeError("addAudioChunkRaw's fifth argument (meta), when provided, must be an object.");
      }
      __privateMethod(this, _ensureNotFinalized, ensureNotFinalized_fn).call(this);
      if (!__privateGet(this, _options).audio)
        throw new Error("No audio track declared.");
      if (typeof __privateGet(this, _options).fastStart === "object" && __privateGet(this, _audioTrack).samples.length === __privateGet(this, _options).fastStart.expectedAudioChunks) {
        throw new Error(`Cannot add more audio chunks than specified in 'fastStart' (${__privateGet(this, _options).fastStart.expectedAudioChunks}).`);
      }
      let audioSample = __privateMethod(this, _createSampleForTrack, createSampleForTrack_fn).call(this, __privateGet(this, _audioTrack), data, type, timestamp, duration, meta);
      if (__privateGet(this, _options).fastStart === "fragmented" && __privateGet(this, _videoTrack)) {
        while (__privateGet(this, _videoSampleQueue).length > 0 && __privateGet(this, _videoSampleQueue)[0].decodeTimestamp <= audioSample.decodeTimestamp) {
          let videoSample = __privateGet(this, _videoSampleQueue).shift();
          __privateMethod(this, _addSampleToTrack, addSampleToTrack_fn).call(this, __privateGet(this, _videoTrack), videoSample);
        }
        if (audioSample.decodeTimestamp <= __privateGet(this, _videoTrack).lastDecodeTimestamp) {
          __privateMethod(this, _addSampleToTrack, addSampleToTrack_fn).call(this, __privateGet(this, _audioTrack), audioSample);
        } else {
          __privateGet(this, _audioSampleQueue).push(audioSample);
        }
      } else {
        __privateMethod(this, _addSampleToTrack, addSampleToTrack_fn).call(this, __privateGet(this, _audioTrack), audioSample);
      }
    }
    /** Finalizes the file, making it ready for use. Must be called after all video and audio chunks have been added. */
    finalize() {
      if (__privateGet(this, _finalized)) {
        throw new Error("Cannot finalize a muxer more than once.");
      }
      if (__privateGet(this, _options).fastStart === "fragmented") {
        for (let videoSample of __privateGet(this, _videoSampleQueue))
          __privateMethod(this, _addSampleToTrack, addSampleToTrack_fn).call(this, __privateGet(this, _videoTrack), videoSample);
        for (let audioSample of __privateGet(this, _audioSampleQueue))
          __privateMethod(this, _addSampleToTrack, addSampleToTrack_fn).call(this, __privateGet(this, _audioTrack), audioSample);
        __privateMethod(this, _finalizeFragment, finalizeFragment_fn).call(this, false);
      } else {
        if (__privateGet(this, _videoTrack))
          __privateMethod(this, _finalizeCurrentChunk, finalizeCurrentChunk_fn).call(this, __privateGet(this, _videoTrack));
        if (__privateGet(this, _audioTrack))
          __privateMethod(this, _finalizeCurrentChunk, finalizeCurrentChunk_fn).call(this, __privateGet(this, _audioTrack));
      }
      let tracks = [__privateGet(this, _videoTrack), __privateGet(this, _audioTrack)].filter(Boolean);
      if (__privateGet(this, _options).fastStart === "in-memory") {
        let mdatSize;
        for (let i = 0; i < 2; i++) {
          let movieBox2 = moov(tracks, __privateGet(this, _creationTime));
          let movieBoxSize = __privateGet(this, _writer).measureBox(movieBox2);
          mdatSize = __privateGet(this, _writer).measureBox(__privateGet(this, _mdat));
          let currentChunkPos = __privateGet(this, _writer).pos + movieBoxSize + mdatSize;
          for (let chunk of __privateGet(this, _finalizedChunks)) {
            chunk.offset = currentChunkPos;
            for (let { data } of chunk.samples) {
              currentChunkPos += data.byteLength;
              mdatSize += data.byteLength;
            }
          }
          if (currentChunkPos < 2 ** 32)
            break;
          if (mdatSize >= 2 ** 32)
            __privateGet(this, _mdat).largeSize = true;
        }
        let movieBox = moov(tracks, __privateGet(this, _creationTime));
        __privateGet(this, _writer).writeBox(movieBox);
        __privateGet(this, _mdat).size = mdatSize;
        __privateGet(this, _writer).writeBox(__privateGet(this, _mdat));
        for (let chunk of __privateGet(this, _finalizedChunks)) {
          for (let sample of chunk.samples) {
            __privateGet(this, _writer).write(sample.data);
            sample.data = null;
          }
        }
      } else if (__privateGet(this, _options).fastStart === "fragmented") {
        let startPos = __privateGet(this, _writer).pos;
        let mfraBox = mfra(tracks);
        __privateGet(this, _writer).writeBox(mfraBox);
        let mfraBoxSize = __privateGet(this, _writer).pos - startPos;
        __privateGet(this, _writer).seek(__privateGet(this, _writer).pos - 4);
        __privateGet(this, _writer).writeU32(mfraBoxSize);
      } else {
        let mdatPos = __privateGet(this, _writer).offsets.get(__privateGet(this, _mdat));
        let mdatSize = __privateGet(this, _writer).pos - mdatPos;
        __privateGet(this, _mdat).size = mdatSize;
        __privateGet(this, _mdat).largeSize = mdatSize >= 2 ** 32;
        __privateGet(this, _writer).patchBox(__privateGet(this, _mdat));
        let movieBox = moov(tracks, __privateGet(this, _creationTime));
        if (typeof __privateGet(this, _options).fastStart === "object") {
          __privateGet(this, _writer).seek(__privateGet(this, _ftypSize));
          __privateGet(this, _writer).writeBox(movieBox);
          let remainingBytes = mdatPos - __privateGet(this, _writer).pos;
          __privateGet(this, _writer).writeBox(free(remainingBytes));
        } else {
          __privateGet(this, _writer).writeBox(movieBox);
        }
      }
      __privateMethod(this, _maybeFlushStreamingTargetWriter, maybeFlushStreamingTargetWriter_fn).call(this);
      __privateGet(this, _writer).finalize();
      __privateSet(this, _finalized, true);
    }
  };
  _options = new WeakMap();
  _writer = new WeakMap();
  _ftypSize = new WeakMap();
  _mdat = new WeakMap();
  _videoTrack = new WeakMap();
  _audioTrack = new WeakMap();
  _creationTime = new WeakMap();
  _finalizedChunks = new WeakMap();
  _nextFragmentNumber = new WeakMap();
  _videoSampleQueue = new WeakMap();
  _audioSampleQueue = new WeakMap();
  _finalized = new WeakMap();
  _validateOptions = new WeakSet();
  validateOptions_fn = function(options) {
    if (typeof options !== "object") {
      throw new TypeError("The muxer requires an options object to be passed to its constructor.");
    }
    if (!(options.target instanceof Target)) {
      throw new TypeError("The target must be provided and an instance of Target.");
    }
    if (options.video) {
      if (!SUPPORTED_VIDEO_CODECS.includes(options.video.codec)) {
        throw new TypeError(`Unsupported video codec: ${options.video.codec}`);
      }
      if (!Number.isInteger(options.video.width) || options.video.width <= 0) {
        throw new TypeError(`Invalid video width: ${options.video.width}. Must be a positive integer.`);
      }
      if (!Number.isInteger(options.video.height) || options.video.height <= 0) {
        throw new TypeError(`Invalid video height: ${options.video.height}. Must be a positive integer.`);
      }
      const videoRotation = options.video.rotation;
      if (typeof videoRotation === "number" && ![0, 90, 180, 270].includes(videoRotation)) {
        throw new TypeError(`Invalid video rotation: ${videoRotation}. Has to be 0, 90, 180 or 270.`);
      } else if (Array.isArray(videoRotation) && (videoRotation.length !== 9 || videoRotation.some((value) => typeof value !== "number"))) {
        throw new TypeError(`Invalid video transformation matrix: ${videoRotation.join()}`);
      }
      if (options.video.frameRate !== void 0 && (!Number.isInteger(options.video.frameRate) || options.video.frameRate <= 0)) {
        throw new TypeError(
          `Invalid video frame rate: ${options.video.frameRate}. Must be a positive integer.`
        );
      }
    }
    if (options.audio) {
      if (!SUPPORTED_AUDIO_CODECS.includes(options.audio.codec)) {
        throw new TypeError(`Unsupported audio codec: ${options.audio.codec}`);
      }
      if (!Number.isInteger(options.audio.numberOfChannels) || options.audio.numberOfChannels <= 0) {
        throw new TypeError(
          `Invalid number of audio channels: ${options.audio.numberOfChannels}. Must be a positive integer.`
        );
      }
      if (!Number.isInteger(options.audio.sampleRate) || options.audio.sampleRate <= 0) {
        throw new TypeError(
          `Invalid audio sample rate: ${options.audio.sampleRate}. Must be a positive integer.`
        );
      }
    }
    if (options.firstTimestampBehavior && !FIRST_TIMESTAMP_BEHAVIORS.includes(options.firstTimestampBehavior)) {
      throw new TypeError(`Invalid first timestamp behavior: ${options.firstTimestampBehavior}`);
    }
    if (typeof options.fastStart === "object") {
      if (options.video) {
        if (options.fastStart.expectedVideoChunks === void 0) {
          throw new TypeError(`'fastStart' is an object but is missing property 'expectedVideoChunks'.`);
        } else if (!Number.isInteger(options.fastStart.expectedVideoChunks) || options.fastStart.expectedVideoChunks < 0) {
          throw new TypeError(`'expectedVideoChunks' must be a non-negative integer.`);
        }
      }
      if (options.audio) {
        if (options.fastStart.expectedAudioChunks === void 0) {
          throw new TypeError(`'fastStart' is an object but is missing property 'expectedAudioChunks'.`);
        } else if (!Number.isInteger(options.fastStart.expectedAudioChunks) || options.fastStart.expectedAudioChunks < 0) {
          throw new TypeError(`'expectedAudioChunks' must be a non-negative integer.`);
        }
      }
    } else if (![false, "in-memory", "fragmented"].includes(options.fastStart)) {
      throw new TypeError(`'fastStart' option must be false, 'in-memory', 'fragmented' or an object.`);
    }
  };
  _writeHeader = new WeakSet();
  writeHeader_fn = function() {
    __privateGet(this, _writer).writeBox(ftyp({
      holdsAvc: __privateGet(this, _options).video?.codec === "avc",
      fragmented: __privateGet(this, _options).fastStart === "fragmented"
    }));
    __privateSet(this, _ftypSize, __privateGet(this, _writer).pos);
    if (__privateGet(this, _options).fastStart === "in-memory") {
      __privateSet(this, _mdat, mdat(false));
    } else if (__privateGet(this, _options).fastStart === "fragmented") {
    } else {
      if (typeof __privateGet(this, _options).fastStart === "object") {
        let moovSizeUpperBound = __privateMethod(this, _computeMoovSizeUpperBound, computeMoovSizeUpperBound_fn).call(this);
        __privateGet(this, _writer).seek(__privateGet(this, _writer).pos + moovSizeUpperBound);
      }
      __privateSet(this, _mdat, mdat(true));
      __privateGet(this, _writer).writeBox(__privateGet(this, _mdat));
    }
    __privateMethod(this, _maybeFlushStreamingTargetWriter, maybeFlushStreamingTargetWriter_fn).call(this);
  };
  _computeMoovSizeUpperBound = new WeakSet();
  computeMoovSizeUpperBound_fn = function() {
    if (typeof __privateGet(this, _options).fastStart !== "object")
      return;
    let upperBound = 0;
    let sampleCounts = [
      __privateGet(this, _options).fastStart.expectedVideoChunks,
      __privateGet(this, _options).fastStart.expectedAudioChunks
    ];
    for (let n of sampleCounts) {
      if (!n)
        continue;
      upperBound += (4 + 4) * Math.ceil(2 / 3 * n);
      upperBound += 4 * n;
      upperBound += (4 + 4 + 4) * Math.ceil(2 / 3 * n);
      upperBound += 4 * n;
      upperBound += 8 * n;
    }
    upperBound += 4096;
    return upperBound;
  };
  _prepareTracks = new WeakSet();
  prepareTracks_fn = function() {
    if (__privateGet(this, _options).video) {
      __privateSet(this, _videoTrack, {
        id: 1,
        info: {
          type: "video",
          codec: __privateGet(this, _options).video.codec,
          width: __privateGet(this, _options).video.width,
          height: __privateGet(this, _options).video.height,
          rotation: __privateGet(this, _options).video.rotation ?? 0,
          decoderConfig: null
        },
        // The fallback contains many common frame rates as factors
        timescale: __privateGet(this, _options).video.frameRate ?? 57600,
        samples: [],
        finalizedChunks: [],
        currentChunk: null,
        firstDecodeTimestamp: void 0,
        lastDecodeTimestamp: -1,
        timeToSampleTable: [],
        compositionTimeOffsetTable: [],
        lastTimescaleUnits: null,
        lastSample: null,
        compactlyCodedChunkTable: []
      });
    }
    if (__privateGet(this, _options).audio) {
      __privateSet(this, _audioTrack, {
        id: __privateGet(this, _options).video ? 2 : 1,
        info: {
          type: "audio",
          codec: __privateGet(this, _options).audio.codec,
          numberOfChannels: __privateGet(this, _options).audio.numberOfChannels,
          sampleRate: __privateGet(this, _options).audio.sampleRate,
          decoderConfig: null
        },
        timescale: __privateGet(this, _options).audio.sampleRate,
        samples: [],
        finalizedChunks: [],
        currentChunk: null,
        firstDecodeTimestamp: void 0,
        lastDecodeTimestamp: -1,
        timeToSampleTable: [],
        compositionTimeOffsetTable: [],
        lastTimescaleUnits: null,
        lastSample: null,
        compactlyCodedChunkTable: []
      });
      if (__privateGet(this, _options).audio.codec === "aac") {
        let guessedCodecPrivate = __privateMethod(this, _generateMpeg4AudioSpecificConfig, generateMpeg4AudioSpecificConfig_fn).call(
          this,
          2,
          // Object type for AAC-LC, since it's the most common
          __privateGet(this, _options).audio.sampleRate,
          __privateGet(this, _options).audio.numberOfChannels
        );
        __privateGet(this, _audioTrack).info.decoderConfig = {
          codec: __privateGet(this, _options).audio.codec,
          description: guessedCodecPrivate,
          numberOfChannels: __privateGet(this, _options).audio.numberOfChannels,
          sampleRate: __privateGet(this, _options).audio.sampleRate
        };
      }
    }
  };
  _generateMpeg4AudioSpecificConfig = new WeakSet();
  generateMpeg4AudioSpecificConfig_fn = function(objectType, sampleRate, numberOfChannels) {
    let frequencyIndices = [96e3, 88200, 64e3, 48e3, 44100, 32e3, 24e3, 22050, 16e3, 12e3, 11025, 8e3, 7350];
    let frequencyIndex = frequencyIndices.indexOf(sampleRate);
    let channelConfig = numberOfChannels;
    let configBits = "";
    configBits += objectType.toString(2).padStart(5, "0");
    configBits += frequencyIndex.toString(2).padStart(4, "0");
    if (frequencyIndex === 15)
      configBits += sampleRate.toString(2).padStart(24, "0");
    configBits += channelConfig.toString(2).padStart(4, "0");
    let paddingLength = Math.ceil(configBits.length / 8) * 8;
    configBits = configBits.padEnd(paddingLength, "0");
    let configBytes = new Uint8Array(configBits.length / 8);
    for (let i = 0; i < configBits.length; i += 8) {
      configBytes[i / 8] = parseInt(configBits.slice(i, i + 8), 2);
    }
    return configBytes;
  };
  _createSampleForTrack = new WeakSet();
  createSampleForTrack_fn = function(track, data, type, timestamp, duration, meta, compositionTimeOffset) {
    let presentationTimestampInSeconds = timestamp / 1e6;
    let decodeTimestampInSeconds = (timestamp - (compositionTimeOffset ?? 0)) / 1e6;
    let durationInSeconds = duration / 1e6;
    let adjusted = __privateMethod(this, _validateTimestamp, validateTimestamp_fn).call(this, presentationTimestampInSeconds, decodeTimestampInSeconds, track);
    presentationTimestampInSeconds = adjusted.presentationTimestamp;
    decodeTimestampInSeconds = adjusted.decodeTimestamp;
    if (meta?.decoderConfig) {
      if (track.info.decoderConfig === null) {
        track.info.decoderConfig = meta.decoderConfig;
      } else {
        Object.assign(track.info.decoderConfig, meta.decoderConfig);
      }
    }
    let sample = {
      presentationTimestamp: presentationTimestampInSeconds,
      decodeTimestamp: decodeTimestampInSeconds,
      duration: durationInSeconds,
      data,
      size: data.byteLength,
      type,
      // Will be refined once the next sample comes in
      timescaleUnitsToNextSample: intoTimescale(durationInSeconds, track.timescale)
    };
    return sample;
  };
  _addSampleToTrack = new WeakSet();
  addSampleToTrack_fn = function(track, sample) {
    if (__privateGet(this, _options).fastStart !== "fragmented") {
      track.samples.push(sample);
    }
    const sampleCompositionTimeOffset = intoTimescale(sample.presentationTimestamp - sample.decodeTimestamp, track.timescale);
    if (track.lastTimescaleUnits !== null) {
      let timescaleUnits = intoTimescale(sample.decodeTimestamp, track.timescale, false);
      let delta = Math.round(timescaleUnits - track.lastTimescaleUnits);
      track.lastTimescaleUnits += delta;
      track.lastSample.timescaleUnitsToNextSample = delta;
      if (__privateGet(this, _options).fastStart !== "fragmented") {
        let lastTableEntry = last(track.timeToSampleTable);
        if (lastTableEntry.sampleCount === 1) {
          lastTableEntry.sampleDelta = delta;
          lastTableEntry.sampleCount++;
        } else if (lastTableEntry.sampleDelta === delta) {
          lastTableEntry.sampleCount++;
        } else {
          lastTableEntry.sampleCount--;
          track.timeToSampleTable.push({
            sampleCount: 2,
            sampleDelta: delta
          });
        }
        const lastCompositionTimeOffsetTableEntry = last(track.compositionTimeOffsetTable);
        if (lastCompositionTimeOffsetTableEntry.sampleCompositionTimeOffset === sampleCompositionTimeOffset) {
          lastCompositionTimeOffsetTableEntry.sampleCount++;
        } else {
          track.compositionTimeOffsetTable.push({
            sampleCount: 1,
            sampleCompositionTimeOffset
          });
        }
      }
    } else {
      track.lastTimescaleUnits = 0;
      if (__privateGet(this, _options).fastStart !== "fragmented") {
        track.timeToSampleTable.push({
          sampleCount: 1,
          sampleDelta: intoTimescale(sample.duration, track.timescale)
        });
        track.compositionTimeOffsetTable.push({
          sampleCount: 1,
          sampleCompositionTimeOffset
        });
      }
    }
    track.lastSample = sample;
    let beginNewChunk = false;
    if (!track.currentChunk) {
      beginNewChunk = true;
    } else {
      let currentChunkDuration = sample.presentationTimestamp - track.currentChunk.startTimestamp;
      if (__privateGet(this, _options).fastStart === "fragmented") {
        let mostImportantTrack = __privateGet(this, _videoTrack) ?? __privateGet(this, _audioTrack);
        if (track === mostImportantTrack && sample.type === "key" && currentChunkDuration >= 1) {
          beginNewChunk = true;
          __privateMethod(this, _finalizeFragment, finalizeFragment_fn).call(this);
        }
      } else {
        beginNewChunk = currentChunkDuration >= 0.5;
      }
    }
    if (beginNewChunk) {
      if (track.currentChunk) {
        __privateMethod(this, _finalizeCurrentChunk, finalizeCurrentChunk_fn).call(this, track);
      }
      track.currentChunk = {
        startTimestamp: sample.presentationTimestamp,
        samples: []
      };
    }
    track.currentChunk.samples.push(sample);
  };
  _validateTimestamp = new WeakSet();
  validateTimestamp_fn = function(presentationTimestamp, decodeTimestamp, track) {
    const strictTimestampBehavior = __privateGet(this, _options).firstTimestampBehavior === "strict";
    const noLastDecodeTimestamp = track.lastDecodeTimestamp === -1;
    const timestampNonZero = decodeTimestamp !== 0;
    if (strictTimestampBehavior && noLastDecodeTimestamp && timestampNonZero) {
      throw new Error(
        `The first chunk for your media track must have a timestamp of 0 (received DTS=${decodeTimestamp}).Non-zero first timestamps are often caused by directly piping frames or audio data from a MediaStreamTrack into the encoder. Their timestamps are typically relative to the age of thedocument, which is probably what you want.

If you want to offset all timestamps of a track such that the first one is zero, set firstTimestampBehavior: 'offset' in the options.
`
      );
    } else if (__privateGet(this, _options).firstTimestampBehavior === "offset" || __privateGet(this, _options).firstTimestampBehavior === "cross-track-offset") {
      if (track.firstDecodeTimestamp === void 0) {
        track.firstDecodeTimestamp = decodeTimestamp;
      }
      let baseDecodeTimestamp;
      if (__privateGet(this, _options).firstTimestampBehavior === "offset") {
        baseDecodeTimestamp = track.firstDecodeTimestamp;
      } else {
        baseDecodeTimestamp = Math.min(
          __privateGet(this, _videoTrack)?.firstDecodeTimestamp ?? Infinity,
          __privateGet(this, _audioTrack)?.firstDecodeTimestamp ?? Infinity
        );
      }
      decodeTimestamp -= baseDecodeTimestamp;
      presentationTimestamp -= baseDecodeTimestamp;
    }
    if (decodeTimestamp < track.lastDecodeTimestamp) {
      throw new Error(
        `Timestamps must be monotonically increasing (DTS went from ${track.lastDecodeTimestamp * 1e6} to ${decodeTimestamp * 1e6}).`
      );
    }
    track.lastDecodeTimestamp = decodeTimestamp;
    return { presentationTimestamp, decodeTimestamp };
  };
  _finalizeCurrentChunk = new WeakSet();
  finalizeCurrentChunk_fn = function(track) {
    if (__privateGet(this, _options).fastStart === "fragmented") {
      throw new Error("Can't finalize individual chunks if 'fastStart' is set to 'fragmented'.");
    }
    if (!track.currentChunk)
      return;
    track.finalizedChunks.push(track.currentChunk);
    __privateGet(this, _finalizedChunks).push(track.currentChunk);
    if (track.compactlyCodedChunkTable.length === 0 || last(track.compactlyCodedChunkTable).samplesPerChunk !== track.currentChunk.samples.length) {
      track.compactlyCodedChunkTable.push({
        firstChunk: track.finalizedChunks.length,
        // 1-indexed
        samplesPerChunk: track.currentChunk.samples.length
      });
    }
    if (__privateGet(this, _options).fastStart === "in-memory") {
      track.currentChunk.offset = 0;
      return;
    }
    track.currentChunk.offset = __privateGet(this, _writer).pos;
    for (let sample of track.currentChunk.samples) {
      __privateGet(this, _writer).write(sample.data);
      sample.data = null;
    }
    __privateMethod(this, _maybeFlushStreamingTargetWriter, maybeFlushStreamingTargetWriter_fn).call(this);
  };
  _finalizeFragment = new WeakSet();
  finalizeFragment_fn = function(flushStreamingWriter = true) {
    if (__privateGet(this, _options).fastStart !== "fragmented") {
      throw new Error("Can't finalize a fragment unless 'fastStart' is set to 'fragmented'.");
    }
    let tracks = [__privateGet(this, _videoTrack), __privateGet(this, _audioTrack)].filter((track) => track && track.currentChunk);
    if (tracks.length === 0)
      return;
    let fragmentNumber = __privateWrapper(this, _nextFragmentNumber)._++;
    if (fragmentNumber === 1) {
      let movieBox = moov(tracks, __privateGet(this, _creationTime), true);
      __privateGet(this, _writer).writeBox(movieBox);
    }
    let moofOffset = __privateGet(this, _writer).pos;
    let moofBox = moof(fragmentNumber, tracks);
    __privateGet(this, _writer).writeBox(moofBox);
    {
      let mdatBox = mdat(false);
      let totalTrackSampleSize = 0;
      for (let track of tracks) {
        for (let sample of track.currentChunk.samples) {
          totalTrackSampleSize += sample.size;
        }
      }
      let mdatSize = __privateGet(this, _writer).measureBox(mdatBox) + totalTrackSampleSize;
      if (mdatSize >= 2 ** 32) {
        mdatBox.largeSize = true;
        mdatSize = __privateGet(this, _writer).measureBox(mdatBox) + totalTrackSampleSize;
      }
      mdatBox.size = mdatSize;
      __privateGet(this, _writer).writeBox(mdatBox);
    }
    for (let track of tracks) {
      track.currentChunk.offset = __privateGet(this, _writer).pos;
      track.currentChunk.moofOffset = moofOffset;
      for (let sample of track.currentChunk.samples) {
        __privateGet(this, _writer).write(sample.data);
        sample.data = null;
      }
    }
    let endPos = __privateGet(this, _writer).pos;
    __privateGet(this, _writer).seek(__privateGet(this, _writer).offsets.get(moofBox));
    let newMoofBox = moof(fragmentNumber, tracks);
    __privateGet(this, _writer).writeBox(newMoofBox);
    __privateGet(this, _writer).seek(endPos);
    for (let track of tracks) {
      track.finalizedChunks.push(track.currentChunk);
      __privateGet(this, _finalizedChunks).push(track.currentChunk);
      track.currentChunk = null;
    }
    if (flushStreamingWriter) {
      __privateMethod(this, _maybeFlushStreamingTargetWriter, maybeFlushStreamingTargetWriter_fn).call(this);
    }
  };
  _maybeFlushStreamingTargetWriter = new WeakSet();
  maybeFlushStreamingTargetWriter_fn = function() {
    if (__privateGet(this, _writer) instanceof StreamTargetWriter) {
      __privateGet(this, _writer).flush();
    }
  };
  _ensureNotFinalized = new WeakSet();
  ensureNotFinalized_fn = function() {
    if (__privateGet(this, _finalized)) {
      throw new Error("Cannot add new video or audio chunks after the file has been finalized.");
    }
  };
  return __toCommonJS(src_exports);
})();
window.Mp4Muxer = Mp4Muxer;
})();

const $ = id => document.getElementById(id);
let AKEY = localStorage.getItem('bb_admin') || '';
let Q = '';
let DATA = { items: [], counts: { active: 0, total: 0 } };

function show(page) {
  for (const id of ['pageHome', 'pageStatus', 'pageBans', 'pageAdmin', 'pagePunish', 'pageReview', 'pageChangelog', 'pageAppeals', 'pageAnnounce', 'pageUsers', 'pagePatrol']) { const elx = $(id); if (elx) elx.classList.toggle('hide', id !== page); }
  $('navHome').classList.toggle('active', page === 'pageHome');
  $('navStatus').classList.toggle('active', page === 'pageStatus');
  $('navBans').classList.toggle('active', page === 'pageBans');
  $('navPunish').classList.toggle('active', page === 'pagePunish');
  $('navLog').classList.toggle('active', page === 'pageChangelog');
  if ($('navPatrol')) $('navPatrol').classList.toggle('active', page === 'pagePatrol');
  $('navAppeal').classList.toggle('active', page === 'pageAppeals');
  $('navReview').classList.toggle('active', page === 'pageReview');
  $('navAnnounce').classList.toggle('active', page === 'pageAnnounce');
  $('navUsers').classList.toggle('active', page === 'pageUsers');
  const _tt = { pageHome: '主页', pageStatus: '服务器状态', pageBans: '封禁处理', pageAdmin: '管理登录', pagePunish: '梯度处罚', pageReview: '复核队列', pageChangelog: '更新日志', pageAnnounce: '公告', pageAppeals: '申诉工单', pageUsers: '用户管理', pagePatrol: '巡查' };
  if ($('topTitle')) $('topTitle').textContent = _tt[page] || '';
}
function route() {
  const h = location.hash || '#/';
  if (h.startsWith('#/bans')) { show('pageBans'); loadList(); }
  else if (h.startsWith('#/status')) { show('pageStatus'); loadStatus(); }
  else if (h.startsWith('#/review')) {
    if (!AKEY) { location.hash = '#/admin'; return; }
    show('pageReview'); loadReview();
  }
  else if (h.startsWith('#/appeals')) {
    if (!AKEY) { location.hash = '#/admin'; return; }
    show('pageAppeals'); loadAppeals();
  }
  else if (h.startsWith('#/users')) {
    if (!AKEY) { location.hash = '#/admin'; return; }
    show('pageUsers'); loadUsers(); loadHwidList();
  }
  else if (h.startsWith('#/announce')) {
    if (!AKEY) { location.hash = '#/admin'; return; }
    show('pageAnnounce'); loadAnnounceAdmin();
  }
  else if (h.startsWith('#/punish')) {
    if (!AKEY) { location.hash = '#/admin'; return; }
    show('pagePunish'); loadPunish();
  }
  else if (h.startsWith('#/changelog')) { if (!AKEY) { location.hash = '#/admin'; return; } show('pageChangelog'); }
  else if (h.startsWith('#/patrol')) { show('pagePatrol'); ptRefreshMe().then(() => ptLoadTypes()).then(loadPatrol); }
  else if (h.startsWith('#/admin')) { if (AKEY) { location.hash = '#/bans'; return; } show('pageAdmin'); }
  else { show('pageHome'); loadList(); }
}
window.addEventListener('hashchange', route);

function fmt(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const months = ['一月','二月','三月','四月','五月','六月','七月','八月','九月','十月','十一月','十二月'];
  const p2 = n => String(n).padStart(2, '0');
  return months[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear() + ', ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
}

function avatar(name) {
  const img = document.createElement('img');
  img.className = 'avatar noselect';
  img.loading = 'lazy';
  img.alt = '';
  img.src = 'https://cravatar.eu/avatar/' + encodeURIComponent(name) + '/25';
  img.onerror = function () {
    const fb = document.createElement('span');
    fb.className = 'avatar-fb';
    fb.textContent = (name || '?').slice(0, 1).toUpperCase();
    if (this.parentNode) this.parentNode.replaceChild(fb, this);
  };
  return img;
}

function render() {
  const tb = $('rows'); tb.innerHTML = '';
  $('navCount').textContent = DATA.counts.active;
  $('stActive').textContent = DATA.counts.active;
  $('stTotal').textContent = DATA.counts.total;
  $('empty').style.display = DATA.items.length ? 'none' : '';
  $('bansHint').textContent = Q ? ('查询 “' + Q + '”') : '';
  for (const b of DATA.items) {
    const tr = document.createElement('tr');
    const tdP = document.createElement('td');
    const box = document.createElement('div'); box.className = 'avatar-name';
    box.appendChild(avatar(b.name));
    const nm = document.createElement('span'); nm.textContent = b.name; box.appendChild(nm);
    tdP.appendChild(box); tr.appendChild(tdP);

    const tdBy = document.createElement('td');
    const ic = document.createElement('span'); ic.className = 'console-ic'; tdBy.appendChild(ic);
    tdBy.appendChild(document.createTextNode(' ' + (b.by || '控制台'))); tr.appendChild(tdBy);

    const tdR = document.createElement('td'); tdR.className = 'reason-cell';
    const rtxt = document.createElement('div'); rtxt.className = 'reason-text';
    rtxt.textContent = b.reason || ''; rtxt.title = (b.reason || '') + '（点击展开/收起）';
    rtxt.onclick = () => rtxt.classList.toggle('open');
    tdR.appendChild(rtxt);
    if (AKEY) {
      // 管理员视图：直接展示内部辅助数据（规则/评分/等级/复核/轨迹/机器码等）
      const brief = b.evidenceBrief || {};
      const parts = [];
      const rules = (brief.topRules && brief.topRules.length) ? brief.topRules : (brief.rule ? [brief.rule] : []);
      if (rules.length) parts.push('规则 ' + rules.join(', '));
      if (brief.score != null) parts.push('评分 ' + brief.score);
      if (brief.level) parts.push('等级 ' + brief.level);
      if (brief.tier) parts.push('层级 ' + brief.tier);
      if (brief.platform) parts.push('平台 ' + brief.platform);
      if (brief.tracePoints != null) parts.push('轨迹 ' + brief.tracePoints + ' 点');
      if (brief.blockSnapshots != null) parts.push('方块 ' + brief.blockSnapshots + ' 组');
      if (brief.reviewRequired === true) parts.push('需人工复核');
      if (brief.lagDegraded === true) parts.push('卡顿保护降级');
      if (b.machineCode) parts.push('机器码 ' + b.machineCode);
      if (b.id) parts.push('ID ' + b.id);
      if (parts.length) {
        const meta = document.createElement('div');
        meta.className = 'muted';
        meta.style.cssText = 'font-size:11.5px;margin-top:4px;line-height:1.5;word-break:break-all;';
        meta.textContent = parts.join(' · ');
        tdR.appendChild(meta);
      }
    }
    tr.appendChild(tdR);

    const tdC = document.createElement('td'); tdC.className = 'nowrap'; tdC.textContent = fmt(b.createdAt); tr.appendChild(tdC);

    const tdE = document.createElement('td'); tdE.className = 'nowrap';
    if (!b.expiresAt) tdE.textContent = '永久 封禁';
    else tdE.textContent = fmt(b.expiresAt) + (b.state === 'expired' ? ' (已过期)' : '');
    if (b.state !== 'active') {
      const lb = document.createElement('span');
      lb.className = 'label ' + (b.state === 'unbanned' ? 'label-unbanned' : 'label-expired');
      lb.textContent = b.state === 'unbanned' ? '已解封' : '已过期';
      tdE.appendChild(document.createTextNode(' ')); tdE.appendChild(lb);
    }
    tr.appendChild(tdE);

    // 公开申诉通道：只有生效中的封禁可以提交工单（已解封/已过期不可申诉）
    const tdAp = document.createElement('td');
    if (b.state === 'active') {
      const apBtn = document.createElement('button'); apBtn.className = 'btn btn-primary appeal-btn'; apBtn.textContent = '申诉';
      apBtn.title = '对这条封禁提交申诉工单';
      apBtn.onclick = () => openAppeal(b);
      tdAp.appendChild(apBtn);
    } else {
      const sp = document.createElement('span'); sp.className = 'no-appeal';
      sp.textContent = b.state === 'unbanned' ? '已解封不可申诉' : '已过期不可申诉';
      tdAp.appendChild(sp);
    }
    tr.appendChild(tdAp);

    const tdA = document.createElement('td'); tdA.className = 'adminCol' + (AKEY ? '' : ' hide');
    // 管理员可直接查看任意封禁的服务端证据（不依赖申诉/复核队列）
    const evBtn = document.createElement('button'); evBtn.className = 'btn btn-default'; evBtn.textContent = '服务端证据';
    evBtn.title = '直接查看该封禁的服务端证据（无需申诉）';
    evBtn.onclick = () => openEvidence(b.id, b.name);
    tdA.appendChild(evBtn);
    if (b.state === 'active') {
      const btn = document.createElement('button'); btn.className = 'btn btn-default'; btn.textContent = '解封';
      btn.onclick = async () => {
        if (!confirm('确认解封 ' + b.name + '？')) return;
        try { await api('/api/admin/unban', { method: 'POST', body: JSON.stringify({ id: b.id }) }); loadList(); }
        catch (e) { alert(e.message); }
      };
      tdA.appendChild(btn);
    }
    const delBtn = document.createElement('button'); delBtn.className = 'btn btn-danger'; delBtn.textContent = '删除';
    delBtn.title = '永久删除这条记录';
    delBtn.onclick = async () => {
      if (!confirm('确认永久删除 ' + b.name + ' 的这条记录？\n原因：' + (b.reason || '').slice(0, 60) + '\n删除后不可恢复' + (b.state === 'active' ? '（生效中的封禁也会一并解除）' : ''))) return;
      try { await api('/api/admin/delete', { method: 'POST', body: JSON.stringify({ id: b.id }) }); loadList(); }
      catch (e) { alert(e.message); }
    };
    tdA.appendChild(delBtn);
    tr.appendChild(tdA);
    tb.appendChild(tr);
  }
  document.querySelectorAll('.adminCol').forEach(el => el.classList.toggle('hide', !AKEY));
}

async function loadList() {
  try {
    if (AKEY) {
      // 管理员登录：直接取完整内部数据（原始封禁原因、规则/评分/等级/轨迹统计、机器码等）
      DATA = await api('/api/admin/list?q=' + encodeURIComponent(Q));
    } else {
      const r = await fetch('/api/public/list?q=' + encodeURIComponent(Q));
      const txt = await r.text();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      DATA = JSON.parse(txt);
    }
    $('empty').textContent = '没有记录';
    render();
  } catch (e) {
    DATA = { items: [], counts: { active: 0, total: 0 } };
    $('empty').textContent = '列表加载失败：' + (e.message || e) + '（刷新重试）';
    render();
  }
}

async function api(path, opts = {}) {
  opts.headers = Object.assign({ 'Content-Type': 'application/json', 'X-Admin-Key': AKEY }, opts.headers || {});
  const r = await fetch(path, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}

// ── 用户管理（管理员：查看玩家设备绑定 / 解绑 / 修改设备码）────────────────
async function loadUsers() {
  const tb = $('userRows'); if (!tb) return; tb.innerHTML = '';
  try {
    const j = await api('/api/admin/users');
    const users = j.users || [];
    $('userEmpty').style.display = users.length ? 'none' : '';
    for (const u of users) {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td'); tdName.textContent = u.name || '—'; tr.appendChild(tdName);
      const tdDev = document.createElement('td'); tdDev.style.textAlign = 'left';
      if (!u.devices || !u.devices.length) { tdDev.textContent = '未绑定'; }
      else {
        for (const d of u.devices) {
          const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:2px 0;';
          const lab = document.createElement('b'); lab.textContent = (d.kind === 'mobile' ? '手机' : '电脑') + '：'; row.appendChild(lab);
          const code = document.createElement('code'); code.textContent = d.code; code.style.cssText = 'font-size:12px;background:var(--sf-bg-elevated, #f4f4f4);padding:2px 5px;border-radius:3px;word-break:break-all;'; row.appendChild(code);
          if (d.banned) {
            const tag = document.createElement('span');
            tag.textContent = d.banExpiresAt ? ('已封禁（至 ' + fmt(d.banExpiresAt) + '）') : '已封禁（永久）';
            tag.style.cssText = 'color:var(--sf-error, #c0392b);font-size:12px;font-weight:600;'; row.appendChild(tag);
          }
          const b1 = document.createElement('button'); b1.className = 'btn btn-default'; b1.style.cssText = 'padding:2px 8px;font-size:12px;'; b1.textContent = '修改设备码';
          b1.onclick = async () => {
            const nc = prompt('输入 ' + (u.name || '') + ' 的' + (d.kind === 'mobile' ? '手机' : '电脑') + '新设备码（16~64 位十六进制）', d.code);
            if (!nc || nc.trim() === d.code) return;
            try { await api('/api/admin/device/setcode', { method: 'POST', body: JSON.stringify({ name: u.name, oldCode: d.code, code: nc.trim() }) }); alert('已修改设备码'); loadUsers(); } catch (e) { alert(e.message); }
          };
          const b2 = document.createElement('button'); b2.className = 'btn btn-danger'; b2.style.cssText = 'padding:2px 8px;font-size:12px;'; b2.textContent = '解绑';
          b2.onclick = async () => {
            if (!confirm('确认解绑 ' + (u.name || '') + ' 的' + (d.kind === 'mobile' ? '手机' : '电脑') + '设备？')) return;
            try { await api('/api/admin/device/unbind', { method: 'POST', body: JSON.stringify({ name: u.name, code: d.code }) }); loadUsers(); } catch (e) { alert(e.message); }
          };
          if (d.banned) {
            const bDur = document.createElement('button'); bDur.className = 'btn btn-default'; bDur.style.cssText = 'padding:2px 8px;font-size:12px;'; bDur.textContent = '改封禁时长';
            bDur.onclick = async () => {
              const mins = askMinutes(d.banExpiresAt);
              if (mins == null) return;
              try { await api('/api/admin/hwid/duration', { method: 'POST', body: JSON.stringify({ code: d.code, minutes: mins }) }); alert(okDurText(mins)); loadUsers(); loadHwidList(); } catch (e) { alert(e.message); }
            };
            const bUn = document.createElement('button'); bUn.className = 'btn btn-default'; bUn.style.cssText = 'padding:2px 8px;font-size:12px;'; bUn.textContent = '解封此设备';
            bUn.onclick = async () => {
              if (!confirm('确认解封 ' + (u.name || '') + ' 的这台' + (d.kind === 'mobile' ? '手机' : '电脑') + '设备？\n' + d.code)) return;
              try { await api('/api/admin/hwid/unban', { method: 'POST', body: JSON.stringify({ code: d.code }) }); alert('已解封该设备'); loadUsers(); loadHwidList(); } catch (e) { alert(e.message); }
            };
            row.appendChild(b1); row.appendChild(bDur); row.appendChild(bUn); row.appendChild(b2);
          } else {
            const b3 = document.createElement('button'); b3.className = 'btn btn-danger'; b3.style.cssText = 'padding:2px 8px;font-size:12px;'; b3.textContent = '封禁该设备';
            b3.onclick = async () => {
              const mins = askMinutes(null);
              if (mins == null) return;
              if (!confirm('确认封禁 ' + (u.name || '') + ' 的这台' + (d.kind === 'mobile' ? '手机' : '电脑') + '设备码？\n' + d.code + '\n时长：' + durLabel(mins))) return;
              try { await api('/api/admin/hwid/ban', { method: 'POST', body: JSON.stringify({ code: d.code, minutes: mins, reason: '管理员封禁设备', player: u.name }) }); alert('已封禁该设备码（' + durLabel(mins) + '）'); loadUsers(); loadHwidList(); } catch (e) { alert(e.message); }
            };
            row.appendChild(b1); row.appendChild(b2); row.appendChild(b3);
          }
          tdDev.appendChild(row);
        }
      }
      tr.appendChild(tdDev);
      const tdSec = document.createElement('td'); tdSec.textContent = String(u.enrolled || 0); tr.appendChild(tdSec);
      const tdOn = document.createElement('td'); tdOn.textContent = u.session ? (u.session.platform + (u.session.blocked ? '（已封禁）' : '')) : '—'; tr.appendChild(tdOn);
      const tdOp = document.createElement('td');
      const bLad = document.createElement('button'); bLad.className = 'btn btn-default'; bLad.style.cssText = 'padding:2px 8px;font-size:12px;margin-right:4px;'; bLad.textContent = '重置阶梯';
      bLad.title = '重置该玩家的梯度处罚阶梯（下次命中从首犯档开始）';
      bLad.onclick = async () => {
        if (!confirm('确认重置玩家「' + (u.name || '') + '」的梯度处罚阶梯？')) return;
        try {
          await api('/api/command', { method: 'POST', body: JSON.stringify({ type: 'resetladder', player: u.name, reason: '重置梯度处罚' }) });
          alert('已发送重置指令，BDS 约 5 秒内生效');
        } catch (e) { alert('失败：' + e.message); }
      };
      tdOp.appendChild(bLad);
      const bAll = document.createElement('button'); bAll.className = 'btn btn-default'; bAll.style.cssText = 'padding:2px 8px;font-size:12px;'; bAll.textContent = '重置全部';
      bAll.onclick = async () => {
        if (!confirm('重置 ' + (u.name || '') + ' 的全部设备绑定与密钥？')) return;
        try { await api('/api/admin/device/reset', { method: 'POST', body: JSON.stringify({ name: u.name }) }); loadUsers(); } catch (e) { alert(e.message); }
      };
      tdOp.appendChild(bAll); tr.appendChild(tdOp);
      tb.appendChild(tr);
    }
  } catch (e) { $('userEmpty').style.display = ''; $('userEmpty').textContent = '加载失败：' + e.message; }
}
if ($('usersRefresh')) $('usersRefresh').onclick = loadUsers;
function durLabel(mins) {
  const m = Number(mins) || 0;
  if (m <= 0) return '永久';
  if (m % 43200 === 0) return (m / 43200) + ' 个月';
  if (m % 1440 === 0) return (m / 1440) + ' 天';
  if (m % 60 === 0) return (m / 60) + ' 小时';
  return m + ' 分钟';
}
function okDurText(mins) { return '已修改封禁时长：' + durLabel(mins); }
function parseDurMinutes(txt) {
  const s = String(txt == null ? '' : txt).trim().toLowerCase();
  if (!s) return null;
  if (s === '0' || s === '永久' || s === '永久封禁' || s === 'perm') return 0;
  const m = /^(\d+)\s*(m|min|分钟|分|h|小时|时|d|天|日|w|周)?$/.exec(s);
  if (!m) return null;
  let n = Number(m[1]); const u = m[2] || 'm';
  if (u === 'h' || u === '小时' || u === '时') n *= 60;
  else if (u === 'd' || u === '天' || u === '日') n *= 1440;
  else if (u === 'w' || u === '周') n *= 10080;
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}
function askMinutes(curExpiresAt) {
  const cur = curExpiresAt ? ('当前到期：' + fmt(curExpiresAt)) : '当前：永久';
  const def = curExpiresAt ? '1440' : '0';
  const s = prompt(cur + '\n输入新时长：数字+单位（如 30m / 2h / 7d / 30d），或 0 / 永久', def);
  if (s == null) return null;
  const mins = parseDurMinutes(s);
  if (mins == null || mins > 5256000) { alert('时长格式不对，示例：60m、12h、7d、30d、永久'); return null; }
  return mins;
}
async function loadHwidList() {
  const tb = $('hwidRows'); if (!tb) return; tb.innerHTML = '';
  try {
    const j = await api('/api/admin/hwid');
    const items = j.items || [];
    $('hwidEmpty').style.display = items.length ? 'none' : '';
    for (const x of items) {
      const tr = document.createElement('tr');
      const tdC = document.createElement('td'); tdC.textContent = x.code || ''; tdC.style.cssText = 'font-family:ui-monospace,Consolas,monospace;font-size:12px;word-break:break-all;'; tr.appendChild(tdC);
      const tdP = document.createElement('td'); tdP.textContent = x.player || '—'; tr.appendChild(tdP);
      const tdR = document.createElement('td'); tdR.textContent = (x.reason || '') + (x.by ? '（' + x.by + '）' : ''); tr.appendChild(tdR);
      const tdE = document.createElement('td'); tdE.textContent = x.expiresAt ? fmt(x.expiresAt) : '永久'; tr.appendChild(tdE);
      const tdS = document.createElement('td');
      const stMap = { active: '生效中', expired: '已过期', revoked: '已解封' };
      tdS.textContent = stMap[x.state] || x.state || '';
      if (x.state === 'active') tdS.style.color = 'var(--sf-error, #c0392b)';
      tr.appendChild(tdS);
      const tdO = document.createElement('td');
      if (x.state === 'active') {
        const bDur = document.createElement('button'); bDur.className = 'btn btn-default'; bDur.style.cssText = 'padding:2px 8px;font-size:12px;margin-right:4px;'; bDur.textContent = '改时长';
        bDur.onclick = async () => {
          const mins = askMinutes(x.expiresAt);
          if (mins == null) return;
          try { await api('/api/admin/hwid/duration', { method: 'POST', body: JSON.stringify({ code: x.code, minutes: mins }) }); alert(okDurText(mins)); loadHwidList(); loadUsers(); } catch (e) { alert(e.message); }
        };
        const b = document.createElement('button'); b.className = 'btn btn-default'; b.style.cssText = 'padding:2px 8px;font-size:12px;'; b.textContent = '解封';
        b.onclick = async () => {
          if (!confirm('确认解封机器码 ' + x.code + '？')) return;
          try { await api('/api/admin/hwid/unban', { method: 'POST', body: JSON.stringify({ code: x.code }) }); loadHwidList(); loadUsers(); } catch (e) { alert(e.message); }
        };
        tdO.appendChild(bDur); tdO.appendChild(b);
      }
      tr.appendChild(tdO);
      tb.appendChild(tr);
    }
  } catch (e) { $('hwidEmpty').style.display = ''; $('hwidEmpty').textContent = '加载失败：' + e.message; }
}
if ($('hwidDur')) $('hwidDur').onchange = () => { $('hwidMins').style.display = $('hwidDur').value === '-1' ? '' : 'none'; };
if ($('hwidBanBtn')) $('hwidBanBtn').onclick = async () => {
  const msg = $('hwidMsg'); const code = ($('hwidCode').value || '').trim().toUpperCase();
  if (!/^[0-9A-F]{16,64}$/.test(code)) { msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '机器码格式非法（16~64 位十六进制）'; return; }
  const dv = $('hwidDur').value; let mins = dv === '-1' ? Number($('hwidMins').value) : Number(dv);
  if (dv === '-1' && !(mins > 0)) { msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '请输入正整数分钟'; return; }
  if (!confirm('确认封禁机器码 ' + code + '（' + (mins > 0 ? mins + ' 分钟' : '永久') + '）？')) return;
  msg.style.color = '#0b5ed7'; msg.textContent = '提交中…';
  try {
    await api('/api/admin/hwid/ban', { method: 'POST', body: JSON.stringify({ code, minutes: mins, reason: ($('hwidReason').value || '').trim() }) });
    msg.style.color = '#1e7b34'; msg.textContent = '已封禁：该设备在线会话已标记阻断，BDS 约 5 秒内踢出；该设备心跳/进服将被拒绝';
    $('hwidCode').value = ''; $('hwidReason').value = ''; loadHwidList(); loadUsers();
  } catch (e) { msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '失败：' + e.message; }
};
if ($('hwidRefresh')) $('hwidRefresh').onclick = loadHwidList;

// ── 公告（公开横幅 + 管理发布/清除）─────────────────────────────────────
function annFmt(ts) { return ts ? new Date(ts).toLocaleString('zh-CN', { hour12: false }) : '永久'; }
async function loadAnnounceBanner() {
  try {
    const r = await fetch('/api/public/announce', { cache: 'no-store' });
    const j = await r.json();
    const a = j && j.announce;
    const el = $('annBanner');
    if (!a || localStorage.getItem('bb_ann_dismiss') === a.id) { el.classList.add('hide'); return; }
    el.className = 'ann-banner ann-' + a.level;
    el.innerHTML = '';
    const body = document.createElement('div'); body.className = 'ann-body';
    const t = document.createElement('b'); t.textContent = '【公告】' + a.title; body.appendChild(t);
    const c = document.createElement('div'); c.className = 'ann-text'; c.textContent = a.content; body.appendChild(c);
    const m = document.createElement('div'); m.className = 'ann-meta'; m.textContent = (a.publisher || '管理员') + ' · ' + annFmt(a.createdAt) + (a.expiresAt ? ' 至 ' + annFmt(a.expiresAt) : '（永久）'); body.appendChild(m);
    const x = document.createElement('button'); x.className = 'ann-x'; x.title = '关闭'; x.textContent = '×';
    x.onclick = () => { localStorage.setItem('bb_ann_dismiss', a.id); el.classList.add('hide'); };
    el.appendChild(body); el.appendChild(x);
  } catch (e) { }
}
async function loadAnnounceAdmin() {
  try {
    const j = await api('/api/admin/announce');
    const cur = $('anCurrent');
    if (j.announce) {
      const a = j.announce;
      cur.textContent = '当前公告：[' + a.level + '] ' + a.title + ' — ' + a.content + '（' + annFmt(a.createdAt) + '，' + (a.expiresAt ? '至 ' + annFmt(a.expiresAt) : '永久') + '）';
      $('anClear').classList.remove('hide');
      if ($('anTitle')) $('anTitle').value = a.title || '';
    } else {
      cur.textContent = '当前没有生效中的公告';
      $('anClear').classList.add('hide');
    }
    const box = $('anHistory'); box.innerHTML = '';
    const hist = j.history || [];
    if (!hist.length) { box.textContent = '暂无历史公告'; return; }
    hist.forEach((h) => {
      const row = document.createElement('div'); row.className = 'ann-hist-row';
      row.textContent = annFmt(h.createdAt) + ' [' + h.level + '] ' + h.title + ' — ' + h.content + (h.expiresAt ? '（至 ' + annFmt(h.expiresAt) + '）' : '（永久）');
      box.appendChild(row);
    });
  } catch (e) { $('anCurrent').textContent = '加载失败：' + e.message; }
}
if ($('anPublish')) $('anPublish').onclick = async () => {
  const title = $('anTitle').value.trim(), content = $('anContent').value.trim();
  if (!title) { $('anMsg').textContent = '标题必填'; return; }
  if (!content) { $('anMsg').textContent = '内容必填'; return; }
  const targets = [];
  if ($('anTgtPanel').checked) targets.push('panel');
  if ($('anTgtClient').checked) targets.push('client');
  if ($('anTgtQq').checked) targets.push('qq');
  if (!targets.length) { $('anMsg').textContent = '至少选择一个发布对象'; return; }
  $('anMsg').textContent = '';
  try {
    const res = await api('/api/admin/announce', { method: 'POST', body: JSON.stringify({ title, content, level: $('anLevel').value, durationMinutes: Number($('anDur').value || 0), targets }) });
    $('anMsg').textContent = '已发布' + (res.qqSent ? '（QQ 已推送）' : targets.includes('qq') ? '（QQ 未配置或推送失败，仅面板/客户端）' : '');
    loadAnnounceAdmin(); loadAnnounceBanner();
setTimeout(function () { autoVideoTick(); }, 2500);
setInterval(function () { autoVideoTick(); }, 20000);
  } catch (e) { $('anMsg').textContent = '发布失败：' + e.message; }
};
if ($('anClear')) $('anClear').onclick = async () => {
  if (!confirm('确认清除当前公告？')) return;
  try { await api('/api/admin/announce/clear', { method: 'POST', body: '{}' }); $('anMsg').textContent = '已清除'; loadAnnounceAdmin(); loadAnnounceBanner(); } catch (e) { $('anMsg').textContent = '清除失败：' + e.message; }
};
// ── 封禁前回放：用证据 JSON（20 分钟移动轨迹 + 方块快照）在 Canvas 上渲染播放 ──
let RP = null;
function closeReplay() {
  if (RP && RP.exportStop) { try { RP.exportStop(); } catch (e) { } }
  if (RP && RP.raf) { try { cancelAnimationFrame(RP.raf); } catch (e) { } }
  RP = null;
  $('replayModal').classList.add('hide');
}
$('replayClose').onclick = closeReplay;
$('replayModal').onclick = function (ev) { if (ev.target === $('replayModal')) closeReplay(); };
function rpFlagNames(f) {
  const out = []; const v = Number(f) || 0;
  if (v & 1) out.push('地面');
  if (v & 2) out.push('冲刺');
  if (v & 4) out.push('鞘翅');
  if (v & 8) out.push('骑乘');
  if (v & 16) out.push('游泳');
  if (v & 32) out.push('水中');
  if (v & 64) out.push('创造');
  if (v & 128) out.push('受伤/击退');
  return out.join('·') || '正常';
}
function rpBlockHue(id) {
  let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 360;
}
function rpRoundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
// ── 16×16 程序化原版风格材质 ─────────────────────────────────────────────────
const RP_TEX_CACHE = {};
function rpTexMake(seed, pick) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 16;
  const x = c.getContext('2d');
  let s = (seed >>> 0) || 1;
  const rnd = function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let py = 0; py < 16; py++) {
    for (let px = 0; px < 16; px++) {
      const col = pick(py, px, rnd);
      const n = Math.round((rnd() - 0.5) * 16);
      const r = Math.max(0, Math.min(255, ((col >> 16) & 255) + n));
      const g = Math.max(0, Math.min(255, ((col >> 8) & 255) + n));
      const b = Math.max(0, Math.min(255, (col & 255) + n));
      x.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
      x.fillRect(px, py, 1, 1);
    }
  }
  return c;
}
function rpTex(kind) {
  if (RP_TEX_CACHE[kind]) return RP_TEX_CACHE[kind];
  const pick = function (arr) { return function (y, x, r) { return arr[Math.floor(r() * arr.length)]; }; };
  const GR = [0x5d9b3c, 0x66a844, 0x71b24d, 0x569137, 0x7ab955];
  const DI = [0x8a5a32, 0x7d5129, 0x96653b, 0x6e4725, 0x9a6b41];
  const ST = [0x8a8a8a, 0x7b7b7b, 0x969696, 0x6f6f6f, 0x828282];
  let t;
  if (kind === 'grass_top') t = rpTexMake(101, pick(GR));
  else if (kind === 'dirt') t = rpTexMake(102, pick(DI));
  else if (kind === 'grass_side') t = rpTexMake(103, function (y, x, r) {
    if (y < 3 || (y === 3 && r() < 0.75) || (y === 4 && r() < 0.3)) return GR[Math.floor(r() * GR.length)];
    return DI[Math.floor(r() * DI.length)];
  });
  else if (kind === 'stone') t = rpTexMake(104, pick(ST));
  else if (kind === 'cobble') t = rpTexMake(105, function (y, x, r) { return (x + y) % 5 === 0 ? 0x4f4f4f : [0x6e6e6e, 0x808080, 0x5a5a5a, 0x909090][Math.floor(r() * 4)]; });
  else if (kind === 'sand') t = rpTexMake(106, pick([0xd7c98b, 0xcbbd7e, 0xe0d39a, 0xc2b372]));
  else if (kind === 'gravel') t = rpTexMake(107, pick([0x807c7a, 0x969290, 0x6b6764, 0xa6a19c]));
  else if (kind === 'leaves') t = rpTexMake(108, function (y, x, r) { return r() < 0.16 ? 0x2b4a1d : [0x3f6b2a, 0x4a7a33, 0x355a24, 0x56883c][Math.floor(r() * 4)]; });
  else if (kind === 'wood') t = rpTexMake(109, function (y, x, r) { return (x % 4 === 1) ? 0x4a351b : [0x6b4f2a, 0x7a5b31, 0x5d4424, 0x866539][Math.floor(r() * 4)]; });
  else if (kind === 'water') t = rpTexMake(110, function (y, x, r) { return r() < 0.3 ? 0x3f78d8 : [0x2f62c4, 0x3a6fd4, 0x2857b4][Math.floor(r() * 3)]; });
  else if (kind === 'snow') t = rpTexMake(111, pick([0xf2f7fb, 0xe6eef5, 0xffffff]));
  else t = rpTexMake(199, pick(ST));
  RP_TEX_CACHE[kind] = t;
  return t;
}
function rpTexKind(id, side) {
  const s = String(id || '').toLowerCase();
  if (/grass_block/.test(s)) return side ? 'grass_side' : 'grass_top';
  if (/dirt|coarse|podzol|farmland|mud|rooted/.test(s)) return 'dirt';
  if (/sand/.test(s)) return 'sand';
  if (/leaf_litter|leaves|moss/.test(s)) return 'leaves';
  if (/log|wood|planks|fence|door|trapdoor|chest|crafting|barrel|scaffold/.test(s)) return 'wood';
  if (/water|ice|bubble/.test(s)) return 'water';
  if (/snow/.test(s)) return 'snow';
  if (/cobble|brick/.test(s)) return 'cobble';
  if (/gravel/.test(s)) return 'gravel';
  return 'stone';
}

// ══ 回放引擎：数据 / 地形推断 / 智能时间轴 / 3D 渲染（面板播放 + 自动导出共用）══
function createReplayEngine(j) {
  const ev = (j && j.evidence) || {};
  const trace = Array.isArray(ev.trace) ? ev.trace : [];
  const snapsRaw = Array.isArray(ev.blockSnapshots) ? ev.blockSnapshots : [];
  const ban = (j && j.ban) || {};
  const title = '封禁前回放 · ' + (ban.name || '') + ' · ' + (j && j.banId || '');
  const meta = '规则 ' + (ev.rule || '-') + ' · 评分 ' + (ev.score == null ? '-' : ev.score) + ' · ' + (ev.platform || '') + ' · 轨迹 ' + trace.length + ' 点 · 方块快照 ' + snapsRaw.length + ' 个 · 捕获于 ' + (ev.capturedAt ? (typeof fmt === 'function' ? fmt(ev.capturedAt) : new Date(ev.capturedAt).toLocaleString('zh-CN', { hour12: false })) : '-') + (ev.manual ? ' · 人工封禁' : (ev.auto ? ' · 自动封禁' : ''));
  if (!trace.length) return null;
  let pts = trace.map(function (p) { return { ts: +p[0], x: +p[1] || 0, y: +p[2] || 0, z: +p[3] || 0, hs: +p[4] || 0, vy: +p[5] || 0, yaw: +p[6] || 0, pitch: +p[7] || 0, flags: +p[8] || 0 }; }).sort(function (a, b) { return a.ts - b.ts; });
  // 断档 >15s 视为不同会话/采样中断：回放只取最后一段连续轨迹
  let segStart = 0;
  for (let i = 1; i < pts.length; i++) if (pts[i].ts - pts[i - 1].ts > 15000) segStart = i;
  if (segStart > 0) pts = pts.slice(segStart);
  const t0 = pts[0].ts, t1 = pts[pts.length - 1].ts, dur = Math.max(1, t1 - t0);
  const snaps = snapsRaw;
  const snapsInSeg = snapsRaw.filter(function (sn) { const at = Number(sn.at); return Number.isFinite(at) && at >= t0 - 60000 && at <= t1 + 8000; });
  const snapsUse = snapsInSeg.length ? snapsInSeg : snapsRaw;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); minY = Math.min(minY, p.y); }
  // 汇总实测方块 → 推断地形（每列以实测最高方块为地表，向下补泥土/石头）
  const obs = new Map();
  let obsCount = 0;
  for (const sn of snapsUse) {
    const scx = Number(sn.cx), scy = Number(sn.cy), scz = Number(sn.cz);
    if (!Number.isFinite(scx) || !Number.isFinite(scy) || !Number.isFinite(scz)) continue;
    for (const raw of (sn.blocks || [])) {
      const ci = raw.indexOf(':'); if (ci <= 0) continue;
      const c = raw.slice(0, ci).split(',').map(Number);
      if (c.length !== 3 || c.some(function (v) { return !Number.isFinite(v); })) continue;
      const k = (scx + c[0]) + ',' + (scy + c[1]) + ',' + (scz + c[2]);
      if (!obs.has(k)) obsCount++;
      obs.set(k, raw.slice(ci + 1));
    }
  }
  let minGroundY = Infinity;
  for (const p of pts) if ((Number(p.flags) & 1) && Number.isFinite(p.y)) minGroundY = Math.min(minGroundY, p.y);
  if (!Number.isFinite(minGroundY)) minGroundY = minY;
  const groundRef = Math.floor(minGroundY) - 1;
  const groundTop = groundRef + 1;
  const obsCols = new Map();
  for (const [k, id] of obs) {
    const a = k.split(',').map(Number);
    const ck = a[0] + ',' + a[2];
    let arr = obsCols.get(ck);
    if (!arr) { arr = []; obsCols.set(ck, arr); }
    arr.push({ y: a[1], id: id });
  }
  let bx0 = minX, bx1 = maxX, bz0 = minZ, bz1 = maxZ;
  for (const sn of snapsUse) {
    const scx = Number(sn.cx), scz = Number(sn.cz);
    if (!Number.isFinite(scx) || !Number.isFinite(scz)) continue;
    bx0 = Math.min(bx0, scx - 2); bx1 = Math.max(bx1, scx + 2);
    bz0 = Math.min(bz0, scz - 2); bz1 = Math.max(bz1, scz + 2);
  }
  const midX = Math.round((bx0 + bx1) / 2), midZ = Math.round((bz0 + bz1) / 2);
  let halfR = Math.ceil(Math.max(bx1 - bx0, bz1 - bz0) / 2) + 4;
  halfR = Math.max(8, Math.min(12, halfR));
  const cols = [];
  const colMap = new Map();
  for (let x = midX - halfR; x <= midX + halfR; x++) {
    for (let z = midZ - halfR; z <= midZ + halfR; z++) {
      const arr = obsCols.get(x + ',' + z);
      let topY = groundRef, topId = 'minecraft:grass_block', ymap = null;
      if (arr && arr.length) {
        ymap = new Map();
        for (const b of arr) ymap.set(b.y, b.id);
        let my = -Infinity, mid = null;
        for (const b of arr) if (b.y > my) { my = b.y; mid = b.id; }
        if (my >= groundRef) { topY = my; topId = mid; }
      }
      const col = { x: x, z: z, topY: topY, topId: topId, ymap: ymap };
      cols.push(col);
      colMap.set(x + ',' + z, col);
    }
  }
  let totalBlocks = 0;
  for (const c of cols) totalBlocks += Math.max(1, c.topY - (groundRef - 3) + 1);
  // ── 智能时间轴：静止加速 / 离地慢放，断档不计入，上限 45 秒 ──
  const ivs = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const dt = Math.max(0.05, (b.ts - a.ts) / 1000);
    const bigGap = dt > 8;
    const airborne = !bigGap && ((Number(b.flags) & 1) === 0 || (Number(a.flags) & 1) === 0);
    const fast = !bigGap && (Math.abs(Number(b.hs) || 0) > 1.5 || Math.abs(Number(b.vy) || 0) > 0.8 || Math.abs(Number(a.vy) || 0) > 0.8);
    ivs.push({ a: a.ts, b: b.ts, w: bigGap ? 0.2 : dt * ((airborne || fast) ? 3.4 : 0.26) });
  }
  if (!ivs.length) ivs.push({ a: t0, b: t0 + (dur || 1000), w: 1 });
  let rawSum = 0; for (const iv of ivs) rawSum += iv.w;
  const uiScale = rawSum > 45 ? 45 / rawSum : 1;
  let uAcc = 0;
  for (const iv of ivs) { iv.w *= uiScale; iv.u0 = uAcc; uAcc += iv.w; iv.u1 = uAcc; }
  const uiTotal = uAcc || 1;
  function traceAtUi(u) {
    u = Math.max(0, Math.min(uiTotal, u));
    for (const iv of ivs) {
      if (u <= iv.u1 + 1e-9) {
        const r = iv.u1 > iv.u0 ? (u - iv.u0) / (iv.u1 - iv.u0) : 0;
        return iv.a + (iv.b - iv.a) * Math.max(0, Math.min(1, r));
      }
    }
    return ivs[ivs.length - 1].b;
  }
  function uiAtTs(ts) {
    if (ts <= t0) return 0;
    if (ts >= t1) return uiTotal;
    for (const iv of ivs) if (ts >= iv.a && ts <= iv.b) {
      const r = iv.b > iv.a ? (ts - iv.a) / (iv.b - iv.a) : 0;
      return iv.u0 + (iv.u1 - iv.u0) * r;
    }
    return uiTotal;
  }
  function idxAt(t) {
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pts[mid].ts <= t) lo = mid; else hi = mid - 1; }
    return lo;
  }
  function sampleAt(t) {
    const i = idxAt(t);
    const a = pts[i], b = pts[Math.min(pts.length - 1, i + 1)];
    if (b === a || b.ts <= a.ts) return { ts: t, x: a.x, y: a.y, z: a.z, hs: a.hs, vy: a.vy, yaw: a.yaw, pitch: a.pitch, flags: a.flags };
    const r = Math.max(0, Math.min(1, (t - a.ts) / (b.ts - a.ts)));
    return {
      ts: t, x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r, z: a.z + (b.z - a.z) * r,
      hs: a.hs + (b.hs - a.hs) * r, vy: a.vy + (b.vy - a.vy) * r,
      yaw: a.yaw + (b.yaw - a.yaw) * r, pitch: a.pitch + (b.pitch - a.pitch) * r,
      flags: r < 0.5 ? a.flags : b.flags
    };
  }
  // 最后一段连续离地的起点 → 异常离地时长 / FLIGHT 标签
  let firstAirTs = null;
  for (let i = pts.length - 2; i >= 0; i--) {
    if ((Number(pts[i].flags) & 1) && (Number(pts[i + 1].flags) & 1) === 0 && pts[i + 1].y > groundTop + 0.6) { firstAirTs = pts[i + 1].ts; break; }
  }
  if (firstAirTs == null) {
    for (const p of pts) if ((Number(p.flags) & 1) === 0 && p.y > groundTop + 0.6) { firstAirTs = p.ts; break; }
  }
  const abnormalAir = firstAirTs != null ? Math.max(0, (t1 - firstAirTs) / 1000) : 0;
  // 原版物理预测
  function buildPhys(g) {
    const traj = [];
    const step = 0.05, landY = g.y;
    let y = g.y, vy = 8.4, rel = 0;
    const total = Math.max(0.5, (t1 - g.ts) / 1000);
    for (let k = 0; k < Math.ceil(total / step) + 2; k++) {
      traj.push({ rel: rel, x: g.x, y: y, z: g.z, vy: vy });
      vy -= 32 * step; y += vy * step;
      if (y <= landY) { y = landY; vy = 0; }
      rel += step;
    }
    return { start: g, traj: traj, landY: landY };
  }
  function buildFall(g) {
    const traj = [];
    const step = 0.05, landY = groundTop;
    let y = g.y, vy = 0, rel = 0;
    const total = Math.max(0.5, (t1 - g.ts) / 1000);
    for (let k = 0; k < Math.ceil(total / step) + 2; k++) {
      traj.push({ rel: rel, x: g.x, y: y, z: g.z, vy: vy });
      vy -= 32 * step; y += vy * step;
      if (y <= landY) { y = landY; vy = 0; }
      rel += step;
    }
    return { start: g, traj: traj, landY: landY };
  }
  let phys = null;
  for (let i = pts.length - 2; i >= 0; i--) {
    if ((Number(pts[i].flags) & 1) && (Number(pts[i + 1].flags) & 1) === 0) { phys = buildPhys(pts[i]); break; }
  }
  if (!phys && pts.length) phys = buildFall(pts[0]);
  function physAt(absTs) {
    if (!phys) return null;
    const rel = Math.max(0, (absTs - phys.start.ts) / 1000);
    let q = phys.traj[0];
    for (const it of phys.traj) { if (it.rel <= rel) q = it; else break; }
    return { x: q.x, y: q.y, z: q.z, vy: q.vy, rel: rel };
  }
  // ── 正交 3D 投影（固定机位 yaw -32° / pitch 32°）──
  const CAM_YAW = -32 * Math.PI / 180, CAM_PITCH = 32 * Math.PI / 180;
  const vvx = Math.sin(CAM_YAW) * Math.cos(CAM_PITCH), vvy = Math.sin(CAM_PITCH), vvz = Math.cos(CAM_YAW) * Math.cos(CAM_PITCH);
  const rl = Math.hypot(vvz, vvx) || 1;
  const rX = vvz / rl, rZ = -vvx / rl;
  const uX = vvy * rZ, uY = vvz * rX - vvx * rZ, uZ = -vvy * rX;
  const anchorX = midX + 0.5, anchorY = groundRef + 1, anchorZ = midZ + 0.5;
  let scScale = 26, scOffX = 640, scOffY = 512;
  (function fitCamera() {
    const cx0 = midX + 0.5, cz0 = midZ + 0.5;
    function rawX(wx, wz) { const dx = wx - cx0, dz = wz - cz0; return dx * rX + dz * rZ; }
    function rawU(wx, wy, wz) { const dx = wx - cx0, dy = wy - (groundRef + 1), dz = wz - cz0; return dx * uX + dy * uY + dz * uZ; }
    let loX = Infinity, hiX = -Infinity, maxU = -Infinity, minU = Infinity;
    for (const c of cols) {
      for (const yy of [c.topY + 1, groundRef - 3]) {
        for (const q of [[c.x, c.z], [c.x + 1, c.z], [c.x, c.z + 1], [c.x + 1, c.z + 1]]) {
          const xr = rawX(q[0], q[1]), ur = rawU(q[0], yy, q[1]);
          loX = Math.min(loX, xr); hiX = Math.max(hiX, xr);
          maxU = Math.max(maxU, ur); minU = Math.min(minU, ur);
        }
      }
    }
    for (const p of pts) {
      const xr = rawX(p.x, p.z), ur = rawU(p.x, p.y + 1.2, p.z);
      loX = Math.min(loX, xr); hiX = Math.max(hiX, xr);
      maxU = Math.max(maxU, ur); minU = Math.min(minU, ur);
    }
    const spanX = Math.max(1, hiX - loX);
    const sH = (1280 - 110) / spanX;
    const sTop = maxU > 0 ? (scOffY - 96) / maxU : 99;
    const sBot = minU < 0 ? (710 - scOffY) / (-minU) : 99;
    scScale = Math.max(12, Math.min(40, Math.min(sH, sTop, sBot)));
    scOffX = 640 - ((loX + hiX) / 2) * scScale;
  })();
  function proj(wx, wy, wz) {
    const dx = wx - anchorX, dy = wy - anchorY, dz = wz - anchorZ;
    return [scOffX + (dx * rX + dz * rZ) * scScale, scOffY - (dx * uX + dy * uY + dz * uZ) * scScale];
  }
  function depthOf(wx, wy, wz) {
    const dx = wx - anchorX, dy = wy - anchorY, dz = wz - anchorZ;
    return dx * vvx + dy * vvy + dz * vvz;
  }
  function drawTexQuad(g, tex, q0, q1, q3, shade) {
    const a = (q1[0] - q0[0]) / 16, b = (q1[1] - q0[1]) / 16;
    const c = (q3[0] - q0[0]) / 16, d = (q3[1] - q0[1]) / 16;
    g.save();
    g.transform(a, b, c, d, q0[0], q0[1]);
    g.drawImage(tex, 0, 0);
    if (shade > 0) { g.fillStyle = 'rgba(0,0,0,' + shade + ')'; g.fillRect(0, 0, 16, 16); }
    g.restore();
  }
  // 静态场景预渲染
  const sceneC = document.createElement('canvas'); sceneC.width = 1280; sceneC.height = 720;
  (function renderStaticScene() {
    const g = sceneC.getContext('2d');
    g.imageSmoothingEnabled = false;
    const sky = g.createLinearGradient(0, 0, 0, 720);
    sky.addColorStop(0, '#3f87c9'); sky.addColorStop(0.45, '#7fb9e6'); sky.addColorStop(0.72, '#cfe8f8'); sky.addColorStop(1, '#eaf5fc');
    g.fillStyle = sky; g.fillRect(0, 0, 1280, 720);
    const sun = g.createRadialGradient(880, 20, 8, 880, 20, 330);
    sun.addColorStop(0, 'rgba(255,255,240,.95)'); sun.addColorStop(0.25, 'rgba(255,255,235,.42)'); sun.addColorStop(1, 'rgba(255,255,235,0)');
    g.fillStyle = sun; g.fillRect(520, 0, 760, 420);
    const cloudDefs = [[midX - 8, groundRef + 30, midZ - 6, 190], [midX + 6, groundRef + 33, midZ - 10, 240], [midX - 4, groundRef + 28, midZ + 9, 170], [midX + 9, groundRef + 30, midZ + 4, 210], [midX - 11, groundRef + 34, midZ + 2, 150]];
    for (const cd of cloudDefs) {
      const q = proj(cd[0], cd[1], cd[2]);
      const cwid = cd[3] * (scScale / 34);
      g.fillStyle = 'rgba(255,255,255,.8)';
      g.beginPath(); g.ellipse(q[0], q[1], cwid * 0.5, cwid * 0.14, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(q[0] - cwid * 0.16, q[1] - cwid * 0.06, cwid * 0.28, cwid * 0.1, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.ellipse(q[0] + cwid * 0.12, q[1] - cwid * 0.08, cwid * 0.24, cwid * 0.09, 0, 0, Math.PI * 2); g.fill();
    }
    const sorted = cols.slice().sort(function (a, b) { return depthOf(a.x + 0.5, groundRef + 2, a.z + 0.5) - depthOf(b.x + 0.5, groundRef + 2, b.z + 0.5); });
    for (const c of sorted) {
      const ty = c.topY, botY = groundRef - 3;
      const nbX = colMap.get((c.x - 1) + ',' + c.z);
      const nbZ = colMap.get(c.x + ',' + (c.z + 1));
      const lowX = nbX ? Math.min(ty, nbX.topY) : botY - 1;
      const lowZ = nbZ ? Math.min(ty, nbZ.topY) : botY - 1;
      for (let y = ty; y > Math.max(lowX, botY - 1); y--) {
        if (y < botY) break;
        const bid = (c.ymap && c.ymap.get(y)) || (y === ty ? c.topId : (y >= groundRef ? 'minecraft:dirt' : 'minecraft:stone'));
        const a0 = proj(c.x, y + 1, c.z), a1 = proj(c.x, y + 1, c.z + 1), a3 = proj(c.x, y, c.z);
        drawTexQuad(g, rpTex(rpTexKind(bid, true)), a0, a1, a3, 0.14);
      }
      for (let y = ty; y > Math.max(lowZ, botY - 1); y--) {
        if (y < botY) break;
        const bid = (c.ymap && c.ymap.get(y)) || (y === ty ? c.topId : (y >= groundRef ? 'minecraft:dirt' : 'minecraft:stone'));
        const b0 = proj(c.x + 1, y + 1, c.z + 1), b1 = proj(c.x, y + 1, c.z + 1), b3 = proj(c.x + 1, y, c.z + 1);
        drawTexQuad(g, rpTex(rpTexKind(bid, true)), b0, b1, b3, 0.25);
      }
      const t0q = proj(c.x, ty + 1, c.z), t1q = proj(c.x + 1, ty + 1, c.z), t3q = proj(c.x, ty + 1, c.z + 1), t2q = proj(c.x + 1, ty + 1, c.z + 1);
      drawTexQuad(g, rpTex(rpTexKind(c.topId, false)), t0q, t1q, t3q, 0);
      g.strokeStyle = 'rgba(0,0,0,.07)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(t0q[0], t0q[1]); g.lineTo(t1q[0], t1q[1]); g.lineTo(t2q[0], t2q[1]); g.lineTo(t3q[0], t3q[1]); g.closePath(); g.stroke();
    }
    const fog = g.createLinearGradient(0, 520, 0, 720);
    fog.addColorStop(0, 'rgba(234,245,252,0)'); fog.addColorStop(1, 'rgba(234,245,252,.5)');
    g.fillStyle = fog; g.fillRect(0, 520, 1280, 200);
  })();
  // ── 角色（史蒂夫风格方块人） ──
  const CHAR_BOXES = [
    { x0: -0.25, x1: -0.03, y0: 0.0, y1: 0.72, z0: -0.12, z1: 0.12, top: '#4653c4', side: '#3b44aa', front: '#3b44aa' },
    { x0: 0.03, x1: 0.25, y0: 0.0, y1: 0.72, z0: -0.12, z1: 0.12, top: '#4653c4', side: '#3b44aa', front: '#3b44aa' },
    { x0: -0.25, x1: 0.25, y0: 0.72, y1: 1.44, z0: -0.13, z1: 0.13, top: '#12b5b5', side: '#0d9c9c', front: '#00a8a8' },
    { x0: -0.49, x1: -0.25, y0: 0.72, y1: 1.44, z0: -0.11, z1: 0.11, top: '#12b5b5', side: '#0d9c9c', front: '#00a8a8' },
    { x0: 0.25, x1: 0.49, y0: 0.72, y1: 1.44, z0: -0.11, z1: 0.11, top: '#12b5b5', side: '#0d9c9c', front: '#00a8a8' },
    { x0: -0.24, x1: 0.24, y0: 1.44, y1: 1.92, z0: -0.24, z1: 0.24, top: '#3d2a18', side: '#c98e66', front: '#d7a377' }
  ];
  const BOX_V = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const BOX_F = [
    { i: [4, 5, 6, 7], n: [0, 0, 1], c: 'front' },
    { i: [1, 0, 3, 2], n: [0, 0, -1], c: 'side' },
    { i: [5, 1, 2, 6], n: [1, 0, 0], c: 'side' },
    { i: [0, 4, 7, 3], n: [-1, 0, 0], c: 'side' },
    { i: [3, 7, 6, 2], n: [0, 1, 0], c: 'top' },
    { i: [4, 0, 1, 5], n: [0, -1, 0], c: 'side' }
  ];
  function drawPlayer(g, p) {
    const yaw = (p.yaw || 0) * Math.PI / 180;
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    function toWorld(lx, ly, lz) {
      return [p.x + (-lx * cyw - lz * syw), p.y + ly, p.z + (-lx * syw + lz * cyw)];
    }
    const sh = proj(p.x, groundTop + 0.02, p.z);
    g.fillStyle = 'rgba(0,0,0,.26)';
    g.beginPath(); g.ellipse(sh[0], sh[1] + 3, 0.5 * scScale, 0.2 * scScale, 0, 0, Math.PI * 2); g.fill();
    const faces = [];
    for (const b of CHAR_BOXES) {
      for (const f of BOX_F) {
        const nx = (-f.n[0] * cyw - f.n[2] * syw), nz = (-f.n[0] * syw + f.n[2] * cyw);
        if (nx * vvx + f.n[1] * vvy + nz * vvz <= 0) continue;
        const q = [];
        for (const vi of f.i) {
          const v = BOX_V[vi];
          q.push(proj.apply(null, toWorld(v[0] ? b.x1 : b.x0, v[1] ? b.y1 : b.y0, v[2] ? b.z1 : b.z0)));
        }
        faces.push({ q: q, col: f.c === 'top' ? b.top : (f.c === 'front' ? b.front : b.side) });
      }
    }
    for (const f of faces) {
      g.beginPath(); g.moveTo(f.q[0][0], f.q[0][1]);
      for (let i = 1; i < 4; i++) g.lineTo(f.q[i][0], f.q[i][1]);
      g.closePath(); g.fillStyle = f.col; g.fill();
      g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 1; g.stroke();
    }
  }
  function wireBox(g, cx, cy, cz, sx, sy, sz, color, dash) {
    const cs = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(function (v) {
      return proj(cx + (v[0] - 0.5) * sx, cy + v[1] * sy, cz + (v[2] - 0.5) * sz);
    });
    const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    g.save(); g.strokeStyle = color; g.lineWidth = 2; g.setLineDash(dash || [5, 4]);
    g.beginPath();
    for (const e of E) { g.moveTo(cs[e[0]][0], cs[e[0]][1]); g.lineTo(cs[e[1]][0], cs[e[1]][1]); }
    g.stroke(); g.restore();
  }
  function groundRing(g, wx, wz, wy, r, color) {
    g.save(); g.strokeStyle = color; g.lineWidth = 2.5; g.setLineDash([7, 5]);
    g.beginPath();
    for (let i = 0; i <= 28; i++) {
      const a = i / 28 * Math.PI * 2;
      const q = proj(wx + Math.cos(a) * r, wy, wz + Math.sin(a) * r);
      if (i === 0) g.moveTo(q[0], q[1]); else g.lineTo(q[0], q[1]);
    }
    g.stroke(); g.restore();
  }
  function pill(g, text, x, y, opt) {
    opt = opt || {};
    g.save();
    g.font = (opt.bold === false ? '' : 'bold ') + (opt.size || 14) + 'px system-ui, "Microsoft YaHei", sans-serif';
    const w = g.measureText(text).width + 18, h = (opt.size || 14) + 12;
    const px = Math.max(6, Math.min(1280 - w - 6, x - w / 2)), py = y - h / 2;
    g.fillStyle = opt.bg || 'rgba(12,18,30,.82)';
    rpRoundRect(g, px, py, w, h, 6); g.fill();
    if (opt.border) { g.strokeStyle = opt.border; g.lineWidth = 1.5; g.stroke(); }
    g.fillStyle = opt.fg || '#f8fafc'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(text, px + 9, py + h / 2 + 1);
    g.restore();
  }
  const ruleName = String(ev.rule || 'unknown');
  const tierName = String(ev.tier || 'S1');
  const evList = Array.isArray(ev.evidence) ? ev.evidence : [];
  const evDetail = (evList[0] && evList[0].detail) || '';
  const srvTps = (ev.server && ev.server.tps != null) ? Number(ev.server.tps) : 20;
  const endClear = pts[pts.length - 1].y - groundRef;

  function renderScene(g, t, videoT, videoDur) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.globalAlpha = 1;
    g.drawImage(sceneC, 0, 0);
    const p = sampleAt(t);
    const ph = physAt(t);
    const onGround = (Number(p.flags) & 1) === 1;
    const dev = ph ? Math.hypot(p.x - ph.x, p.y - ph.y, p.z - ph.z) : 0;
    const flyingNow = !onGround && p.y > groundTop + 0.9;
    if (phys) {
      g.save(); g.setLineDash([6, 5]); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.92)';
      g.beginPath(); let st = false;
      for (const it of phys.traj) {
        if (phys.start.ts + it.rel * 1000 > t) break;
        const q = proj(it.x, it.y + 0.08, it.z);
        if (!st) { g.moveTo(q[0], q[1]); st = true; } else g.lineTo(q[0], q[1]);
      }
      g.stroke();
      g.strokeStyle = 'rgba(239,68,68,.95)'; g.lineWidth = 2.5; g.setLineDash([8, 6]);
      g.beginPath(); let st2 = false;
      for (const q0 of pts) {
        if (q0.ts < phys.start.ts) continue;
        if (q0.ts > t) break;
        const q = proj(q0.x, q0.y + 0.15, q0.z);
        if (!st2) { g.moveTo(q[0], q[1]); st2 = true; } else g.lineTo(q[0], q[1]);
      }
      const cq = proj(p.x, p.y + 0.15, p.z);
      if (!st2) g.moveTo(cq[0], cq[1]);
      g.lineTo(cq[0], cq[1]);
      g.stroke(); g.restore();
      wireBox(g, ph.x, ph.y, ph.z, 0.9, 1.1, 0.9, 'rgba(255,255,255,.88)', [4, 4]);
      if (dev > 0.6 && !onGround) {
        const obQ = proj(p.x, p.y, p.z), pq = proj(ph.x, ph.y + 0.55, ph.z);
        g.save(); g.strokeStyle = 'rgba(239,68,68,.82)'; g.lineWidth = 2; g.setLineDash([6, 5]);
        g.beginPath(); g.moveTo(obQ[0], obQ[1]); g.lineTo(pq[0], pq[1]); g.stroke(); g.restore();
        wireBox(g, p.x, p.y, p.z, 0.64, 1.9, 0.64, 'rgba(255,120,200,.9)', [5, 4]);
        const topQ = proj(p.x, p.y + 2.1, p.z);
        pill(g, '观测位置 Δ' + dev.toFixed(2) + '格', topQ[0], topQ[1] - 12, { bg: 'rgba(10,14,24,.86)', fg: '#ffd7ea', border: 'rgba(255,120,200,.7)', size: 14 });
      }
    }
    groundRing(g, p.x, p.z, groundTop + 0.03, 0.95, flyingNow ? 'rgba(239,68,68,.95)' : 'rgba(56,189,248,.9)');
    if (flyingNow) {
      const gq = proj(p.x, groundTop, p.z), oq = proj(p.x, p.y, p.z);
      g.save(); g.strokeStyle = 'rgba(239,68,68,.8)'; g.lineWidth = 2; g.setLineDash([5, 5]);
      g.beginPath(); g.moveTo(oq[0], oq[1]); g.lineTo(gq[0], gq[1]); g.stroke(); g.restore();
      const fd = firstAirTs != null ? Math.max(0, (t - firstAirTs) / 1000) : 0;
      pill(g, 'FLIGHT ' + fd.toFixed(1) + 's', (gq[0] + oq[0]) / 2, (gq[1] + oq[1]) / 2, { bg: 'rgba(24,8,10,.88)', fg: '#fecaca', border: 'rgba(239,68,68,.85)', size: 15 });
    }
    drawPlayer(g, p);
    // HUD
    g.save();
    g.fillStyle = 'rgba(10,16,28,.88)'; rpRoundRect(g, 18, 18, 316, 92, 10); g.fill();
    g.fillStyle = '#ef4444'; rpRoundRect(g, 18, 18, 5, 92, 2); g.fill();
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.fillStyle = '#f8fafc'; g.font = 'bold 21px system-ui, "Microsoft YaHei", sans-serif';
    g.fillText(ruleName + ' · ' + tierName, 36, 48);
    g.fillStyle = '#94a3b8'; g.font = '13px system-ui, sans-serif';
    g.fillText('BAN | 评分 ' + (ev.score == null ? '-' : ev.score) + ' | TPS ' + srvTps, 36, 70);
    g.fillStyle = '#f87171'; g.font = '13px system-ui, "Microsoft YaHei", sans-serif';
    const evTxt = '证据: ' + (evDetail || '-');
    g.fillText(evTxt.length > 27 ? evTxt.slice(0, 27) + '…' : evTxt, 36, 94);
    const tx = 946, tw = 316;
    g.fillStyle = 'rgba(10,16,28,.86)'; rpRoundRect(g, tx, 18, tw, 178, 10); g.fill();
    g.fillStyle = '#e2e8f0'; g.font = 'bold 13px system-ui, "Microsoft YaHei", sans-serif';
    g.fillText('原版物理 20TPS / TELEMETRY', tx + 14, 42);
    g.font = '13px ui-monospace, Consolas, monospace';
    const phase = onGround ? 'ON_GROUND' : (ph ? (ph.rel < 0.26 && ph.vy > 0 ? 'RISING' : 'FALLING') : 'FALLING');
    const lines = [
      '回放 t = ' + ((t - t0) / 1000).toFixed(2) + 's（视频 ' + videoT.toFixed(2) + 's）',
      '观测 XYZ ' + p.x.toFixed(2) + ', ' + p.y.toFixed(2) + ', ' + p.z.toFixed(2),
      '水平速度 ' + p.hs.toFixed(2) + '  垂直 ' + (p.vy >= 0 ? '+' : '') + p.vy.toFixed(2),
      'flags = ' + (Number(p.flags) || 0) + ' (' + (onGround ? 'ON_GROUND' : 'AIRBORNE') + ')',
      '物理位置 ' + (ph ? ph.x.toFixed(2) + ', ' + ph.y.toFixed(2) + ', ' + ph.z.toFixed(2) : '-'),
      '原版偏差 Δ' + dev.toFixed(2) + ' 格 · ' + phase
    ];
    g.fillStyle = 'var(--sf-border-accented, #cbd5e1)';
    for (let i = 0; i < lines.length; i++) g.fillText(lines[i], tx + 14, 66 + i * 21);
    g.fillStyle = flyingNow ? 'rgba(127,29,29,.82)' : 'rgba(20,83,45,.78)';
    rpRoundRect(g, tx, 206, 152, 28, 14); g.fill();
    g.fillStyle = flyingNow ? '#fca5a5' : '#86efac'; g.font = 'bold 13px system-ui, "Microsoft YaHei", sans-serif';
    g.fillText((flyingNow ? '● 无权限飞行' : '● 原版物理正常'), tx + 14, 225);
    g.fillStyle = 'rgba(10,16,28,.86)'; rpRoundRect(g, 18, 618, 392, 86, 10); g.fill();
    g.fillStyle = '#e2e8f0'; g.font = 'bold 12px system-ui, "Microsoft YaHei", sans-serif';
    g.fillText('原版 16×16 材质  |  实测 5×5×5  |  地形推断', 32, 642);
    g.fillStyle = 'var(--sf-border-accented, #cbd5e1)'; g.font = '13px system-ui, "Microsoft YaHei", sans-serif';
    g.fillText('方块 ' + totalBlocks + '（实测 ' + obsCount + '）· 样本 ' + pts.length, 32, 664);
    g.fillStyle = '#94a3b8'; g.font = '12px system-ui, "Microsoft YaHei", sans-serif';
    g.fillText('白虚线=原版物理预测 · 静止段已加速 · 真实 ' + Math.round(dur / 1000) + 's → ' + Math.round(videoDur) + 's', 32, 686);
    g.fillStyle = 'rgba(10,16,28,.86)'; rpRoundRect(g, 900, 638, 362, 66, 10); g.fill();
    g.fillStyle = 'var(--sf-border-accented, #cbd5e1)'; g.font = 'bold 13px system-ui, "Microsoft YaHei", sans-serif';
    g.fillText('最大偏移 0.00 格 · 异常离地 ' + abnormalAir.toFixed(1) + 's', 914, 663);
    g.fillStyle = '#f87171';
    g.fillText('终点离地净空 +' + endClear.toFixed(2) + ' 格（原版物理不可达）', 914, 688);
    g.restore();
  }
  return {
    ev: ev, ban: ban, title: title, meta: meta, snaps: snaps, pts: pts,
    uiTotal: uiTotal, traceAtUi: traceAtUi, uiAtTs: uiAtTs, sampleAt: sampleAt,
    renderScene: renderScene, totalBlocks: totalBlocks, obsCount: obsCount, dur: dur, t0: t0, t1: t1
  };
}

// 把回放引擎编码成 MP4（WebCodecs H.264 + mp4-muxer）
async function encodeReplayMp4(eng, opts) {
  opts = opts || {};
  const FPS = 30;
  const sp = Math.max(1, Math.min(8, Number(opts.speed) || 1));
  const videoDur = Math.max(0.5, eng.uiTotal / sp);
  const frames = Math.max(2, Math.round(videoDur * FPS));
  const rw = 1280, rh = 720;
  const rc = document.createElement('canvas'); rc.width = rw; rc.height = rh;
  const rx = rc.getContext('2d'); rx.imageSmoothingEnabled = false;
  const hasWebCodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'
    && typeof window.Mp4Muxer !== 'undefined' && window.Mp4Muxer && typeof Mp4Muxer.Muxer === 'function' && typeof Mp4Muxer.ArrayBufferTarget === 'function';
  if (!hasWebCodecs) throw new Error('当前浏览器不支持 WebCodecs / mp4-muxer，无法导出 MP4');
  const codecs = ['avc1.42001f', 'avc1.42E01E', 'avc1.4D401F', 'avc1.64001F'];
  let cfg = null;
  for (const c of codecs) {
    try {
      const sup = await VideoEncoder.isConfigSupported({ codec: c, width: rw, height: rh, bitrate: 5500000, framerate: FPS });
      if (sup && sup.supported) { cfg = { codec: c, width: rw, height: rh, bitrate: 5500000, framerate: FPS }; break; }
    } catch (e) { }
  }
  if (!cfg) throw new Error('当前浏览器没有可用的 H.264 编码器');
  const muxer = new Mp4Muxer.Muxer({
    target: new Mp4Muxer.ArrayBufferTarget(),
    video: { codec: 'avc', width: rw, height: rh, frameRate: FPS },
    fastStart: 'in-memory'
  });
  let encErr = null;
  const encoder = new VideoEncoder({
    output: function (chunk, meta) { try { muxer.addVideoChunk(chunk, meta); } catch (eM) { } },
    error: function (e) { encErr = e; }
  });
  encoder.configure(cfg);
  const frameUs = Math.round(1000000 / FPS);
  try {
    for (let i = 0; i < frames; i++) {
      if (opts.isAborted && opts.isAborted()) throw new Error('aborted');
      if (encErr) throw encErr;
      const ui = frames <= 1 ? 0 : (i / (frames - 1)) * eng.uiTotal;
      const vt = frames <= 1 ? 0 : (i / (frames - 1)) * videoDur;
      eng.renderScene(rx, eng.traceAtUi(ui), vt, videoDur);
      const vf = new VideoFrame(rc, { timestamp: i * frameUs, duration: frameUs });
      encoder.encode(vf, { keyFrame: i % (FPS * 2) === 0 });
      vf.close();
      while (encoder.encodeQueueSize > 4) await new Promise(function (r) { setTimeout(r, 4); });
      if (opts.onProgress && (i % 10 === 0 || i === frames - 1)) opts.onProgress(i + 1, frames);
      if (i % 4 === 0) await new Promise(function (r) { setTimeout(r, 0); });
    }
    await encoder.flush();
    if (encErr) throw encErr;
    try { encoder.close(); } catch (eC) { }
    muxer.finalize();
    const buf = muxer.target.buffer;
    if (!buf || !buf.byteLength) throw new Error('MP4 封装结果为空');
    return { blob: new Blob([buf], { type: 'video/mp4' }), videoDur: videoDur, frames: frames };
  } catch (e) {
    try { if (encoder.state !== 'closed') encoder.close(); } catch (eC2) { }
    throw e;
  }
}

function openReplay(j) {
  closeReplay();
  const eng = createReplayEngine(j);
  const body = $('replayBody');
  if (!eng) {
    const ban0 = (j && j.ban) || {};
    $('replayTitle').textContent = '封禁前回放 · ' + (ban0.name || '') + ' · ' + (j && j.banId || '');
    $('replayMeta').textContent = '';
    body.innerHTML = '<div class="muted" style="padding:12px 0;">该封禁记录没有移动轨迹（可能是离线/后台封禁，或证据尚未回传），无法生成回放。</div>';
    $('replayModal').classList.remove('hide');
    return;
  }
  $('replayTitle').textContent = eng.title;
  $('replayMeta').textContent = eng.meta;
  body.innerHTML =
    '<div class="replay-flex">' +
      '<div class="replay-main">' +
        '<canvas id="replayWorld" class="replay-canvas" width="1280" height="720"></canvas>' +
        '<div class="replay-ctl">' +
          '<button class="btn btn-primary" id="rpPlay" type="button">▶ 播放</button>' +
          '<button class="replay-snap-btn" id="rpSpeed" type="button">速度 1x</button>' +
          '<button class="replay-snap-btn" id="rpExport" type="button" title="导出 3D 轨迹回放 MP4（H.264，可直接在浏览器播放）">● 导出视频</button>' +
          '<span class="muted" id="rpExportNote" style="font-size:12px;"></span>' +
          '<input type="range" id="rpRange" min="0" max="1000" value="0">' +
          '<span id="rpTime" style="min-width:150px;text-align:right;">0.0s</span>' +
        '</div>' +
        '<div class="muted" id="rpInfo" style="font-size:12px;"></div>' +
      '</div>' +
      '<div class="replay-side">' +
        '<div style="font-weight:700;font-size:13px;margin-bottom:4px;">轨迹样本 / 方块快照</div>' +
        '<div class="muted" id="rpSnapInfo" style="font-size:12px;margin-top:4px;"></div>' +
        '<div class="replay-snaps" id="rpSnaps"></div>' +
      '</div>' +
    '</div>';
  $('replayModal').classList.remove('hide');
  const snaps = eng.snaps;
  const cw = $('replayWorld'), cx = cw.getContext('2d');
  const range = $('rpRange'), timeEl = $('rpTime'), infoEl = $('rpInfo'), snapInfo = $('rpSnapInfo');
  const uiTotal = eng.uiTotal;
  let curUi = 0, playing = false, speed = 1, lastFrame = 0;
  function drawAt(ui) {
    curUi = Math.max(0, Math.min(uiTotal, ui));
    const t = eng.traceAtUi(curUi);
    eng.renderScene(cx, t, curUi, uiTotal);
    const p = eng.sampleAt(t);
    range.value = String(Math.round(curUi / uiTotal * 1000));
    timeEl.textContent = curUi.toFixed(1) + 's / ' + uiTotal.toFixed(1) + 's（回放 ' + ((t - eng.t0) / 1000).toFixed(1) + 's）';
    infoEl.textContent = '时间 ' + new Date(p.ts).toLocaleString('zh-CN', { hour12: false }) + ' · 坐标 (' + p.x.toFixed(2) + ', ' + p.y.toFixed(2) + ', ' + p.z.toFixed(2) + ') · 水平速度 ' + p.hs.toFixed(2) + ' b/s · 垂直 ' + p.vy.toFixed(2) + ' b/s · yaw ' + p.yaw.toFixed(1) + '° · ' + rpFlagNames(p.flags);
    snapInfo.textContent = '体素地形：方块 ' + eng.totalBlocks + '（实测 ' + eng.obsCount + '）· 轨迹 ' + eng.pts.length + ' 样本 · 智能时间轴（静止加速 / 异常慢放）';
  }
  range.oninput = function () { playing = false; $('rpPlay').textContent = '▶ 播放'; drawAt(Number(range.value) / 1000 * uiTotal); };
  $('rpPlay').onclick = function () {
    if (playing) { playing = false; $('rpPlay').textContent = '▶ 播放'; return; }
    if (curUi >= uiTotal - 0.05) curUi = 0;
    playing = true; $('rpPlay').textContent = '⏸ 暂停';
    lastFrame = performance.now();
    const step = function (now) {
      if (!playing || !RP) return;
      const dt = Math.min(0.25, (now - lastFrame) / 1000); lastFrame = now;
      curUi += dt * speed;
      if (curUi >= uiTotal) { curUi = uiTotal; drawAt(curUi); playing = false; $('rpPlay').textContent = '▶ 重新播放'; return; }
      drawAt(curUi);
      RP.raf = requestAnimationFrame(step);
    };
    RP.raf = requestAnimationFrame(step);
  };
  $('rpSpeed').onclick = function () {
    speed = speed >= 4 ? 1 : (speed >= 2 ? 4 : 2);
    $('rpSpeed').textContent = '速度 ' + speed + 'x';
  };
  $('rpExport').onclick = function () {
    let sp = prompt('导出视频：整体倍速（1=标准智能时间轴：静止加速+异常慢放；2–8=在基础上再加速）', '1');
    if (sp === null) return;
    sp = Math.max(1, Math.min(8, parseInt(sp, 10) || 1));
    const btn = $('rpExport'), note = $('rpExportNote');
    if (btn.dataset.busy === '1') return;
    btn.dataset.busy = '1'; btn.disabled = true;
    playing = false;
    const playBtn = $('rpPlay'); if (playBtn) playBtn.textContent = '▶ 播放';
    const safeName = String((eng.ban && eng.ban.name) || 'player').replace(/[\\/:*?"<>|]/g, '_');
    const safeId = String((j && j.banId) || '').replace(/[\\/:*?"<>|]/g, '_');
    const fnBase = 'MC3D-轨迹回放-' + safeName + (safeId ? '-' + safeId : '');
    let aborted = false;
    function restoreBtn() { btn.dataset.busy = ''; btn.disabled = false; btn.textContent = '● 导出视频'; if (RP && RP.exportStop) RP.exportStop = null; }
    if (RP) RP.exportStop = function () { aborted = true; };
    btn.textContent = '● 生成 MP4…';
    encodeReplayMp4(eng, {
      speed: sp,
      isAborted: function () { return aborted || !$('rpExport') || $('replayModal').classList.contains('hide'); },
      onProgress: function (i, n) {
        btn.textContent = '● 生成 MP4 ' + Math.round(i / n * 100) + '%';
        if (note) note.textContent = '正在生成 3D 回放 MP4（H.264）… ' + i + '/' + n + ' 帧';
      }
    }).then(function (res) {
      const blob = res.blob;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = fnBase + '.mp4'; document.body.appendChild(a); a.click(); a.remove();
      try { if (window._replayPreviewUrl) URL.revokeObjectURL(window._replayPreviewUrl); } catch (e0) { }
      window._replayPreviewUrl = url;
      if (note) {
        note.innerHTML = '';
        note.appendChild(document.createTextNode('已导出 ' + fnBase + '.mp4（' + (blob.size / 1048576).toFixed(2) + ' MB，MP4/H.264，可直接在浏览器播放）'));
        const pv = document.createElement('a');
        pv.href = url; pv.target = '_blank'; pv.rel = 'noopener'; pv.textContent = ' ▶ 在浏览器播放'; pv.style.color = '#60a5fa';
        note.appendChild(pv);
      }
      restoreBtn(); drawAt(curUi);
    }).catch(function (e) {
      if (aborted) { if (note) note.textContent = '已取消'; restoreBtn(); drawAt(curUi); return; }
      if (note) note.textContent = '';
      restoreBtn(); drawAt(curUi);
      alert('导出失败：' + (e && e.message || e));
    });
  };
  const snapsBox = $('rpSnaps');
  snaps.slice().sort(function (a, b) { return Number(a.at) - Number(b.at); }).forEach(function (sn, i) {
    const btn = document.createElement('button'); btn.className = 'replay-snap-btn'; btn.type = 'button';
    btn.textContent = '快照 ' + (i + 1) + ' · ' + new Date(sn.at).toLocaleTimeString('zh-CN', { hour12: false });
    btn.onclick = function () { playing = false; $('rpPlay').textContent = '▶ 播放'; drawAt(eng.uiAtTs(Number(sn.at))); };
    snapsBox.appendChild(btn);
  });
  RP = { raf: 0 };
  drawAt(0);
}

// ══ 管理面板打开期间自动生成待处理封禁的回放视频（不依赖本机任何常驻程序）══
let __autoVidBusy = false, __autoVidLast = 0;
function setAutoVidStatus(text, done) {
  try {
    let el = document.getElementById('autoVidToast');
    if (!el) {
      el = document.createElement('div'); el.id = 'autoVidToast';
      el.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;background:rgba(15,23,42,.94);color:#e2e8f0;padding:9px 13px;border-radius:8px;font-size:12px;max-width:460px;box-shadow:0 4px 18px rgba(0,0,0,.35);display:none;border:1px solid rgba(148,163,184,.35);';
      document.body.appendChild(el);
    }
    el.textContent = text; el.style.display = 'block';
    try { clearTimeout(window.__autoVidToastT); } catch (e) { }
    if (done) window.__autoVidToastT = setTimeout(function () { el.style.display = 'none'; }, 8000);
  } catch (e) { }
}
async function autoVideoTick(force) {
  if (__autoVidBusy || !AKEY) return;
  if (typeof createReplayEngine !== 'function' || typeof encodeReplayMp4 !== 'function') return;
  if (!force && Date.now() - __autoVidLast < 45000) return;
  __autoVidLast = Date.now();
  __autoVidBusy = true;
  try {
    let pend = [];
    try { const r = await api('/api/admin/evidence/pending'); pend = Array.isArray(r.items) ? r.items : []; } catch (e) { return; }
    if (!pend.length) return;
    for (const it of pend) {
      try {
        setAutoVidStatus('后台自动生成 MC3D 回放视频：' + it.name + ' …（' + it.banId + '）');
        const j = await api('/api/admin/evidence?banId=' + encodeURIComponent(it.banId));
        const eng = createReplayEngine(j);
        if (!eng) continue;
        const res = await encodeReplayMp4(eng, { speed: 1, onProgress: function (i, n) { setAutoVidStatus('后台自动生成回放视频：' + it.name + ' ' + Math.round(i / n * 100) + '%'); } });
        const up = await fetch('/api/bds/evidence-video?banId=' + encodeURIComponent(it.banId), {
          method: 'POST',
          headers: { 'Content-Type': 'video/mp4', 'X-Admin-Key': AKEY },
          body: res.blob
        });
        if (!up.ok) throw new Error('上传失败 HTTP ' + up.status);
        setAutoVidStatus('已自动生成并保存 ' + it.name + ' 的回放视频（' + (res.blob.size / 1048576).toFixed(2) + ' MB）', true);
        try { loadList(); } catch (e2) { }
      } catch (e) {
        setAutoVidStatus('自动生成失败：' + it.name + ' - ' + (e && e.message || e), true);
      }
    }
  } finally { __autoVidBusy = false; }
}

loadAnnounceBanner();
setInterval(loadAnnounceBanner, 30000);

// ── 服务器状态监控（公开，无需登录）─────────────────────────────────────
function fmtClock(ts) {
  if (!ts) return '—';
  try { return new Date(ts).toLocaleTimeString('zh-CN', { hour12: false }); } catch (e) { return ''; }
}
function fmtAgo(ms) {
  if (ms == null) return '';
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 10) return '刚刚';
  if (s < 60) return s + ' 秒前';
  if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
  if (s < 86400) return Math.floor(s / 3600) + ' 小时 ' + Math.floor((s % 3600) / 60) + ' 分钟前';
  return Math.floor(s / 86400) + ' 天前';
}
function fmtDur(sec) {
  if (sec == null) return '—';
  sec = Math.max(0, Math.floor(sec));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  if (d > 0) return d + ' 天 ' + h + ' 小时';
  if (h > 0) return h + ' 小时 ' + m + ' 分';
  if (m > 0) return m + ' 分 ' + (sec % 60) + ' 秒';
  return sec + ' 秒';
}
function stSetTd(id, nodeOrText) {
  const td = $(id); if (!td) return; td.innerHTML = '';
  if (nodeOrText && typeof nodeOrText === 'object' && nodeOrText.nodeType === 1) td.appendChild(nodeOrText); else td.textContent = String(nodeOrText == null ? '—' : nodeOrText);
}
function stBadge(text, cls) { const el = document.createElement('span'); el.className = 'label ' + cls; el.textContent = text; return el; }
function renderStatus(j, detail) {
  const sv = j.server || {};
  if (detail === undefined) detail = true;
  const states = {
    online: ['服务器运行中', 'st-ok', '在线'],
    degraded: ['心跳延迟 / 状态不稳定', 'st-warn', '不稳定'],
    offline: ['服务器离线或反作弊桥失联', 'st-bad', '离线'],
    unknown: ['暂无心跳数据', 'st-muted', '未知']
  };
  const cur = states[sv.state] || states.unknown;
  const hero = $('stHero'); hero.dataset.state = sv.state || 'unknown'; hero.classList.remove('hide');
  $('stTitle').textContent = cur[0];
  $('stSub').textContent = detail
    ? ((sv.lastSeen ? ('最后心跳：' + fmtAgo(sv.ageMs) + '（' + fmtClock(sv.lastSeen) + '）') : '尚无心跳上报') + ' · 版本 ' + (sv.ver || '—') + ' · 每 15 秒自动刷新')
    : ('公开页面 · 无需管理员登录 · 每 15 秒自动刷新（仅公开在线状态）');
  if (!detail) {
    ['stPlayers','stTps','stUptime','stClients','stBans','stTotalBans','stAppeals','stRules'].forEach((id) => { $(id).textContent = '—'; });
    stSetTd('stRowServer', stBadge(cur[2], cur[1]));
    stSetTd('stRowServerDesc', '仅公开在线状态；详细指标（版本 / 在线玩家 / TPS / 客户端 / 封禁统计）仅管理员登录后可见');
    stSetTd('stRowVer', '—'); stSetTd('stRowVerDesc', '需管理员登录查看');
    stSetTd('stRowClients', '—'); stSetTd('stRowClientsDesc', '需管理员登录查看');
    stSetTd('stRowBans', '—'); stSetTd('stRowBansDesc', '需管理员登录查看');
    $('stUpdated').textContent = '· 公开状态 更新于 ' + fmtClock(j.now || Date.now()) + '（管理员登录可看详细指标）';
    if (sv.online == null && sv.state) {
      $('stSub').textContent = '公开页面 · 无需管理员登录 · 每 15 秒自动刷新（仅在线状态）';
    }
    return;
  }
  $('stPlayers').textContent = sv.players == null ? '—' : (sv.players + ' 人');
  $('stTps').textContent = sv.tps == null ? '—' : Number(sv.tps).toFixed(1);
  $('stUptime').textContent = fmtDur(sv.uptimeSec);
  const cl = j.clients || {}, bn = j.bans || {}, ap = j.appeals || {}, ru = j.rules || {};
  $('stClients').textContent = (cl.online == null ? 0 : cl.online) + ' 个';
  $('stBans').textContent = (bn.active == null ? 0 : bn.active) + ' 条';
  $('stTotalBans').textContent = (bn.total == null ? 0 : bn.total) + ' 条';
  $('stAppeals').textContent = (ap.open == null ? 0 : ap.open) + ' 个';
  $('stRules').textContent = (ru.count == null ? 0 : ru.count) + ' 条';

  stSetTd('stRowServer', stBadge(cur[2], cur[1]));
  stSetTd('stRowServerDesc', sv.lastSeen ? ('最后心跳 ' + fmtAgo(sv.ageMs) + '（' + fmtClock(sv.lastSeen) + '）' + (sv.ageMs > 1200000 ? '，超过 20 分钟判定离线' : '')) : '还没有收到过 BDS 心跳上报');
  stSetTd('stRowVer', sv.ver ? stBadge(sv.ver, 'st-info') : '—');
  stSetTd('stRowVerDesc', '心跳间隔 15 分钟；上报失败时每 30 秒自动重试');
  const plat = Object.keys(cl.platforms || {}).map((k) => k + ' ' + cl.platforms[k]).join(' · ');
  stSetTd('stRowClients', stBadge((cl.online || 0) + ' 个在线', (cl.online > 0 ? 'st-ok' : 'st-muted')));
  stSetTd('stRowClientsDesc', plat || '暂无专用客户端在线');
  stSetTd('stRowBans', stBadge('正常', 'st-ok'));
  stSetTd('stRowBansDesc', '生效 ' + (bn.active || 0) + ' 条（永久 ' + (bn.permanent || 0) + ' · 临时 ' + (bn.temporary || 0) + '）· 历史共 ' + (bn.total || 0) + ' 条 · 待处理申诉 ' + (ap.open || 0) + ' 个 · 梯度处罚规则 ' + (ru.count || 0) + ' 条');
  $('stUpdated').textContent = '· 更新于 ' + fmtClock(j.now || Date.now());
}
function renderStatusError(e) {
  $('stHero').dataset.state = 'error';
  $('stTitle').textContent = '状态获取失败';
  $('stSub').textContent = '接口 /api/public/status 请求失败：' + ((e && e.message) || e) + '（每 15 秒自动重试）';
  $('stUpdated').textContent = '· 更新失败 ' + fmtClock(Date.now());
}
async function loadStatus() {
  try {
    if (AKEY) {
      const rd = await fetch('/api/status/detail', { cache: 'no-store', headers: { 'X-Admin-Key': AKEY } });
      const jd = await rd.json().catch(() => ({}));
      if (rd.ok && jd && jd.ok) { renderStatus(jd, true); return; }
    }
    const r = await fetch('/api/public/status', { cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
    renderStatus(j, false);
  } catch (e) { renderStatusError(e); }
}
$('stRefresh').onclick = () => loadStatus();
setInterval(() => { if ((location.hash || '#/').startsWith('#/status')) loadStatus(); }, 15000);

function setAdminUi() {
  $('adminToggle').textContent = AKEY ? '管理 · 已登录' : '管理登录';
  $('adminPanel').classList.toggle('hide', !AKEY);
  $('selfTestPanel').classList.toggle('hide', !AKEY);
  $('loginPanel').classList.toggle('hide', !!AKEY);
  document.querySelectorAll('.adminCol, .adminOnly').forEach(el => el.classList.toggle('hide', !AKEY));
  if (document.getElementById('ptWho')) ptRenderWho();
}

// ── 梯度处罚面板：读/改 /api/admin/punish ────────────────────────────────
const PUNISH_ACTIONS = [
  ['auto', '自动（默认规则）'], ['none', '不处罚（忽略）'], ['notice', '仅提示'], ['kick', '踢出'],
  ['ban', '封禁（按分钟）'], ['banperm', '永久封禁'], ['tiered', '梯度升级（提示→踢→封→永封）']
];
let PUNISH_RULES = [];
function renderPunish(rules) {
  PUNISH_RULES = rules || [];
  const tb = $('punishRows'); tb.innerHTML = '';
  let lastGroup = '';
  for (const r of PUNISH_RULES) {
    if (r.group !== lastGroup) {
      lastGroup = r.group;
      const gtr = document.createElement('tr'); gtr.className = 'punish-group';
      const gtd = document.createElement('td'); gtd.colSpan = 5; gtd.textContent = r.group;
      gtr.appendChild(gtd); tb.appendChild(gtr);
    }
    const tr = document.createElement('tr'); tr.dataset.id = r.id;
    const tdL = document.createElement('td');
    const nm = document.createElement('div'); nm.style.fontWeight = '600'; nm.textContent = r.label; tdL.appendChild(nm);
    const ds = document.createElement('div'); ds.className = 'punish-desc'; ds.textContent = r.id + ' · ' + r.desc; tdL.appendChild(ds);
    tr.appendChild(tdL);

    const tdW = document.createElement('td');
    const w = document.createElement('input'); w.className = 'w-input'; w.type = 'number'; w.min = '0'; w.max = '100'; w.value = String(r.weight);
    tdW.appendChild(w); tr.appendChild(tdW);

    const tdA = document.createElement('td');
    const sel = document.createElement('select'); sel.className = 'a-select';
    for (const [v, label] of PUNISH_ACTIONS) {
      const o = document.createElement('option'); o.value = v; o.textContent = label;
      if (v === (r.action || 'auto')) o.selected = true;
      sel.appendChild(o);
    }
    tdA.appendChild(sel); tr.appendChild(tdA);

    const tdM = document.createElement('td');
    const m = document.createElement('input'); m.className = 'm-input'; m.type = 'number'; m.min = '0'; m.max = '525600'; m.value = String(r.banMinutes == null ? 60 : r.banMinutes);
    tdM.appendChild(m); tr.appendChild(tdM);
    tb.appendChild(tr);
  }
}
async function loadPunish() {
  $('punishMsg').textContent = '';
  try {
    const j = await api('/api/admin/punish');
    renderPunish(j.rules || []);
  } catch (e) { $('punishMsg').style.color = 'var(--sf-error, #c0392b)'; $('punishMsg').textContent = '加载失败：' + e.message; }
}
$('ladderResetBtn').onclick = async () => {
  const msg = $('ladderMsg'); const name = ($('ladderName').value || '').trim();
  if (!name) { msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '请填写玩家名'; return; }
  if (!confirm('确认重置玩家「' + name + '」的梯度处罚阶梯？重置后该玩家下次命中外挂按首犯档计算（不影响已有封禁记录）')) return;
  msg.style.color = '#0b5ed7'; msg.textContent = '发送中…';
  try {
    const r = await api('/api/command', { method: 'POST', body: JSON.stringify({ type: 'resetladder', player: name, reason: '重置梯度处罚' }) });
    msg.style.color = '#1e7b34'; msg.textContent = '已入队 #' + r.id + '，BDS 约 5 秒内生效（重置后下次命中从首犯档开始）';
  } catch (e) { msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '失败：' + e.message; }
};
$('punishSave').onclick = async () => {
  const rules = [];
  document.querySelectorAll('#punishRows tr[data-id]').forEach(tr => {
    rules.push({
      id: tr.dataset.id,
      weight: Number(tr.querySelector('.w-input').value),
      action: tr.querySelector('.a-select').value,
      banMinutes: Number(tr.querySelector('.m-input').value)
    });
  });
  const msg = $('punishMsg'); msg.style.color = '#0b5ed7'; msg.textContent = '保存中…';
  try {
    const j = await api('/api/admin/punish', { method: 'POST', body: JSON.stringify({ rules }) });
    renderPunish(j.rules || []);
    msg.style.color = '#1e7b34'; msg.textContent = '已保存（' + new Date(j.updatedAt).toLocaleTimeString('zh-CN', { hour12: false }) + '），BDS 桥 60 秒内生效';
  } catch (e) { msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '保存失败：' + e.message; }
};

$('stBtn').onclick = async () => {
  const player = ($('stPlayer').value || '').trim();
  const msg = $('stMsg');
  if (!player) { msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '玩家名必填'; return; }
  try { localStorage.setItem('bb_st_player', player); } catch (e) { }
  $('stBtn').disabled = true;
  msg.style.color = '#0b5ed7'; msg.textContent = '发送中…';
  try {
    const r = await api('/api/command', { method: 'POST', body: JSON.stringify({ type: 'kick', player, reason: '反作弊自检：检测到异常行为', minutes: 0 }) });
    msg.textContent = '已入队 #' + r.id + '，等待 BDS 拉取（最多 80 秒）…';
    const deadline = Date.now() + 80000;
    let done = false;
    while (Date.now() < deadline) {
      await new Promise(ok => setTimeout(ok, 1500));
      try {
        const st = await api('/api/command?id=' + encodeURIComponent(r.id));
        const c = st.cmd || {};
        if (c.done) {
          done = true;
          msg.style.color = '#1e7b34';
          msg.textContent = 'BDS 已执行（' + new Date(c.doneAt).toLocaleTimeString('zh-CN', { hour12: false }) + '）——游戏里应被踢出并看到 [BedrockAC] 提示';
          break;
        }
      } catch (e) { }
    }
    if (!done) { msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '80 秒内未收到 ack：确认你在游戏里在线，再看控制台 beacon 是否还在跳'; }
  } catch (e) {
    msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '失败：' + e.message;
  } finally { $('stBtn').disabled = false; }
};
try { const p = localStorage.getItem('bb_st_player'); if (p) $('stPlayer').value = p; } catch (e) { }

$('adminToggle').onclick = () => {
  if (AKEY) {
    // 已登录：直接去封禁页，顶部就是「新增封禁」表单
    if (location.hash !== '#/bans') location.hash = '#/bans'; else loadList();
  } else {
    location.hash = '#/admin';
  }
};

// ── 申诉工单（公开提交 / 管理员查看与提示）───────────────────────────────
let appealCurrent = null;
function openAppeal(b) {
  appealCurrent = b;
  $('apPlayer').value = b.name || '';
  $('apText').value = '';
  $('apContact').value = '';
  $('apMsg').textContent = '';
  $('apMsg').style.color = 'var(--sf-error, #c0392b)';
  $('appealBanInfo').textContent = '封禁记录 ' + b.id + ' · 原因：' + (b.reason || '未填写') +
    ' · 过期：' + (b.expiresAt ? fmt(b.expiresAt) : '永久') + '（仅生效中的封禁可申诉）';
  $('appealModal').classList.remove('hide');
  setTimeout(() => { try { $('apText').focus(); } catch (e) { } }, 30);
}
function closeAppeal() { $('appealModal').classList.add('hide'); appealCurrent = null; }
$('appealClose').onclick = closeAppeal;
$('appealCancel').onclick = closeAppeal;
$('appealModal').onclick = (ev) => { if (ev.target === $('appealModal')) closeAppeal(); };
$('appealSubmit').onclick = async () => {
  if (!appealCurrent) return;
  const text = ($('apText').value || '').trim();
  const contact = ($('apContact').value || '').trim();
  const msg = $('apMsg');
  if (text.length < 5) { msg.textContent = '申诉内容至少 5 个字'; return; }
  if (text.length > 500) { msg.textContent = '申诉内容最多 500 字'; return; }
  $('appealSubmit').disabled = true; msg.style.color = '#0b5ed7'; msg.textContent = '提交中…';
  try {
    const r = await fetch('/api/appeal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      banId: appealCurrent.id, player: appealCurrent.name, appealText: text, contact }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    msg.style.color = '#1e7b34';
    msg.textContent = '工单已提交（编号 ' + j.id + '），管理员登录后会看到；请等待处理。';
    setTimeout(closeAppeal, 1200);
  } catch (e) {
    msg.style.color = 'var(--sf-error, #c0392b)'; msg.textContent = '提交失败：' + e.message;
  } finally { $('appealSubmit').disabled = false; }
};

function appealPromptText(sum) {
  const total = Number(sum.total) || 0, pending = Number(sum.pending) || 0, invalid = Number(sum.invalid) || 0;
  if (total <= 0) return '';
  if (invalid > 0 && pending === 0) return '有 ' + total + ' 个工单，但是已解封或已过期的无效。';
  if (invalid > 0) return '有 ' + total + ' 个工单，其中 ' + pending + ' 个待处理，但是 ' + invalid + ' 个已解封或已过期的无效。';
  return '有 ' + total + ' 个工单待处理。';
}
async function refreshAppeals(showAlert) {
  if (!AKEY) { $('navAppealCount').textContent = '0'; return; }
  try {
    const j = await api('/api/admin/appeals?q=');
    const sum = j.summary || { total: 0, pending: 0, invalid: 0 };
    $('navAppealCount').textContent = String(sum.total || 0);
    const tip = appealPromptText(sum);
    $('appealSummary').textContent = tip ? ('· ' + tip) : '';
    if (showAlert && tip) { setTimeout(() => { try { alert(tip); } catch (e) { } }, 120); }
  } catch (e) { }
}
function escHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}
function hms(ts) {
  const d = new Date(Number(ts) + 8 * 3600 * 1000);
  const p2 = (n) => String(n).padStart(2, '0');
  return p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds());
}
function traceFlagsText(f) {
  const names = [[1,'地面'],[2,'疾跑'],[4,'鞘翅'],[8,'骑乘'],[16,'游泳'],[32,'水中'],[64,'创造'],[128,'受伤/弹跳']];
  const out = [];
  for (const [b, n] of names) if (Number(f) & b) out.push(n);
  return out.join('·') || '-';
}
function closeEvidence() { $('evidenceModal').classList.add('hide'); }
$('evClose').onclick = closeEvidence;
$('evidenceModal').onclick = (ev) => { if (ev.target === $('evidenceModal')) closeEvidence(); };
function renderEvidence(j) {
  const ev = j.evidence || {};
  const ban = j.ban || {};
  const brief = ban.evidenceBrief || {};
  const trace = Array.isArray(ev.trace) ? ev.trace : [];
  const snaps = Array.isArray(ev.blockSnapshots) ? ev.blockSnapshots : [];
  const evList = Array.isArray(ev.evidence) ? ev.evidence : [];
  let maxV = 0, sumV = 0, maxVy = 0;
  for (const p of trace) { maxV = Math.max(maxV, Number(p[4]) || 0); sumV += Number(p[4]) || 0; maxVy = Math.max(maxVy, Math.abs(Number(p[5]) || 0)); }
  const avgV = trace.length ? sumV / trace.length : 0;
  const win = ev.window || {};
  let html = '';
  html += '<div class="ev-title">封禁与检测概要</div>';
  html += '<table class="ev-table"><tbody>';
  const row = (k, v) => '<tr><th style="width:150px;">' + escHtml(k) + '</th><td>' + v + '</td></tr>';
  html += row('玩家 / 记录', escHtml(ban.name || '?') + ' <span class="ev-k">· ' + escHtml(j.banId || '') + '</span>');
  html += row('封禁原因', escHtml(ban.reason || '-') + (ban.by ? ' <span class="ev-k">（' + escHtml(ban.by) + '）</span>' : ''));
  html += row('捕获时间', escHtml(fmt(ev.capturedAt || brief.capturedAt || 0)) + '（北京时间）');
  html += row('命中规则 / 评分', escHtml(ev.rule || brief.rule || '-') + ' · ' + escHtml(ev.score != null ? ev.score : (brief.score || 0)) + ' 分 · ' + escHtml(ev.level || brief.level || '-') + (ev.action ? ' · 动作 ' + escHtml(ev.action) : '') + (ev.tier ? ' · 层级 ' + escHtml(ev.tier) : ''));
  html += row('复核标记', (ev.reviewRequired === true || brief.reviewRequired === true ? '<b style="color:var(--sf-error, #c0392b);">需人工复核</b>' : '无需复核') + (ev.lagDegraded === true || brief.lagDegraded === true ? ' · <b style="color:var(--sf-warning, #b36b00);">卡顿保护已降级</b>' : '') + ' · OP豁免=' + ((ev.op || brief.op) ? '是' : '否'));
  html += row('策略分支', escHtml(ev.policyBranch || '-'));
  const po = ev.panelOverride;
  html += row('面板覆盖', po ? ('规则 ' + escHtml(po.rule) + ' · action=' + escHtml(po.action) + ' · weight=' + escHtml(po.weight == null ? '-' : po.weight) + ' · banMinutes=' + escHtml(po.banMinutes == null ? '-' : po.banMinutes)) : '未覆盖（走默认策略）');
  html += row('平台', escHtml(ev.platform || brief.platform || 'Unknown') + (ev.clientInfo ? ' <span class="ev-k">· platformType=' + escHtml(ev.clientInfo.platformType || '') + ' · mem=' + escHtml(ev.clientInfo.memoryTier || '') + ' · rd=' + escHtml(ev.clientInfo.maxRenderDistance || '') + '</span>' : ''));
  if (ev.caps) {
    const c = ev.caps;
    html += row('caps 能力门控', 'deviceDetect=' + (c.deviceDetect ? '<b>true</b>' : 'false') + ' · desktopProbe=' + (c.desktopProbe ? 'true' : 'false') + ' · injectionOk=' + (c.injectionOk ? 'true' : 'false') + ' · harmonyGray=' + (c.harmonyGray ? 'true' : 'false') + '<br><span class="ev-k">allowedDeviceRules: ' + escHtml((c.allowedDeviceRules || []).join(', ') || '（无，服务端检测档）') + '</span>');
  }
  const sv = ev.server || {};
  html += row('服务端性能 / 网络', 'TPS ' + escHtml(sv.tps != null ? sv.tps : (brief.tps || '-')) + ' · 档位 ' + escHtml(sv.perfTier || '-') + ' · 复现 ' + escHtml(sv.verifyLevel || '-') + ' · 采样 ' + (Number(sv.sampleTicks) ? (Number(sv.sampleTicks) * 50) + 'ms' : '-') + ' · ping ' + escHtml(ev.ping != null ? ev.ping : (brief.ping || 0)) + 'ms');
  html += row('移动轨迹窗口', trace.length + ' 点（约 ' + escHtml(Math.round(trace.length * ((win.sampleMs || 1000) / 60000))) + ' 分钟，上限 ' + escHtml(win.maxMinutes || 2.5) + ' 分钟） · ' + (trace.length ? escHtml(fmt(trace[0][0])) + ' → ' + escHtml(fmt(trace[trace.length - 1][0])) : '-'));
  html += row('轨迹统计', '平均水平速度 ' + avgV.toFixed(2) + ' b/s · 最高 ' + maxV.toFixed(2) + ' b/s · 最大垂直速度 ' + maxVy.toFixed(2) + ' b/s');
  html += row('方块快照', snaps.length + ' 个（' + escHtml(ev.blockShape || '5×5×5') + '）');
  html += '</tbody></table>';

  if (ban.hasVideo === true) {
    const vurl = '/api/evidence/video?banId=' + encodeURIComponent(j.banId || ban.id || '') + '&key=' + encodeURIComponent(AKEY);
    html += '<div style="margin:10px 0 4px;"><div class="ev-title">MC3D 3D 回放视频（自动生成）</div>';
    html += '<video controls playsinline preload="metadata" style="width:100%;max-height:520px;background:#000;border-radius:8px;display:block;" src="' + escHtml(vurl) + '"></video>';
    html += '<div style="margin:6px 0 10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;"><a href="' + escHtml(vurl) + '" download style="padding:4px 10px;border:1px solid var(--sf-border-accented, #cbd5e1);border-radius:6px;text-decoration:none;">下载 MP4</a><span class="muted" style="font-size:12px;">自动生成于 ' + escHtml(fmt(ban.videoAt || 0)) + ' · ' + ((Number(ban.videoSize) || 0) / 1048576).toFixed(2) + ' MB</span></div></div>';
  }
  html += '<div style="margin:10px 0 4px;"><button class="btn btn-primary" id="evReplayBtn" type="button">▶ 浏览器内 3D 回放 / 重新导出</button></div>';
  html += '<div class="ev-title">命中证据明细</div>';
  if (evList.length) {
    html += '<table class="ev-table"><thead><tr><th>规则</th><th>分值</th><th>详情</th></tr></thead><tbody>';
    for (const e of evList) html += '<tr><td class="nowrap">' + escHtml(e.rule) + '</td><td>' + escHtml(e.weight) + '</td><td>' + escHtml(e.detail) + '</td></tr>';
    html += '</tbody></table>';
  } else html += '<div class="muted">无证据明细</div>';

  html += '<div class="ev-title">服务端移动轨迹（' + trace.length + ' 点）</div>';
  if (trace.length) {
    html += '<div class="ev-scroll"><table class="ev-table" style="margin:0;"><thead><tr><th>时间(北京)</th><th>X</th><th>Y</th><th>Z</th><th>水平速度 b/s</th><th>垂直速度 b/s</th><th>yaw</th><th>pitch</th><th>状态</th></tr></thead><tbody>';
    for (const p of trace) {
      html += '<tr><td class="nowrap">' + hms(p[0]) + '</td><td>' + p[1] + '</td><td>' + p[2] + '</td><td>' + p[3] + '</td><td>' + p[4] + '</td><td>' + p[5] + '</td><td>' + p[6] + '</td><td>' + p[7] + '</td><td class="nowrap">' + escHtml(traceFlagsText(p[8])) + '</td></tr>';
    }
    html += '</tbody></table></div>';
  } else html += '<div class="muted">该封禁没有移动轨迹（可能是后台/命令封禁或证据未上传）</div>';

  html += '<div class="ev-title">周围方块快照（' + snaps.length + ' 个）</div>';
  if (snaps.length) {
    for (const sn of snaps) {
      html += '<details style="margin-bottom:6px;"><summary>中心 (' + escHtml(sn.cx) + ', ' + escHtml(sn.cy) + ', ' + escHtml(sn.cz) + ') · ' + escHtml(fmt(sn.at)) + ' · 规则 ' + escHtml(sn.rule || '-') + ' · 评分 ' + escHtml(sn.score) + ' · 非空气方块 ' + (sn.blocks ? sn.blocks.length : 0) + ' 个</summary>';
      html += '<div class="ev-pre">' + escHtml((sn.blocks || []).join('\n') || '（全为空气或未读到方块）') + '</div>';
      html += '</details>';
    }
  } else html += '<div class="muted">无方块快照</div>';

  html += '<div class="ev-title">完整原始数据</div>';
  html += '<details><summary>展开 JSON（可复制，用于复核/回放）</summary><pre class="ev-pre" id="evRaw"></pre></details>';
  $('evBody').innerHTML = html;
  try { $('evRaw').textContent = JSON.stringify(ev, null, 2); } catch (e) { }
  const rb = $('evReplayBtn');
  if (rb) rb.onclick = function () { openReplay(j); };
}
async function openEvidence(banId, player) {
  $('evTitle').textContent = '服务端证据 · ' + (player || '') + ' · ' + banId;
  $('evBody').innerHTML = '<div class="muted">加载中…</div>';
  $('evidenceModal').classList.remove('hide');
  try {
    const j = await api('/api/admin/evidence?banId=' + encodeURIComponent(banId));
    renderEvidence(j);
  } catch (e) {
    $('evBody').innerHTML = '<div class="msg" style="margin-left:0;">加载失败：' + escHtml(e.message) + '</div>';
  }
}

function appealStateInfo(a) {
  switch (a.effectiveStatus) {
    case 'open': return ['待处理', 'st-open'];
    case 'approved': return ['已通过·已解封', 'st-handled'];
    case 'handled': return ['已处理', 'st-handled'];
    case 'invalid_unbanned': return ['无效（已解封）', 'st-invalid'];
    case 'invalid_expired': return ['无效（已过期）', 'st-invalid'];
    case 'invalid_missing': return ['无效（记录已删）', 'st-invalid'];
    default: return [String(a.effectiveStatus || ''), 'st-invalid'];
  }
}
async function loadAppeals() {
  if (!AKEY) return;
  const tb = $('appealRows'); if (!tb) return;
  try {
    const j = await api('/api/admin/appeals?q=');
    const sum = j.summary || { total: 0, pending: 0, invalid: 0, handled: 0 };
    const tip = appealPromptText(sum);
    $('appealSummary').textContent = tip ? ('· ' + tip) : '';
    $('navAppealCount').textContent = String(sum.total || 0);
    tb.innerHTML = '';
    const items = j.items || [];
    $('appealEmpty').style.display = items.length ? 'none' : '';
    for (const a of items) {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td'); td1.className = 'nowrap'; td1.textContent = fmt(a.createdAt); tr.appendChild(td1);
      const td2 = document.createElement('td'); td2.textContent = a.player || ''; tr.appendChild(td2);
      const td3 = document.createElement('td');
      td3.textContent = a.banReason || '';
      if (a.evidenceBrief) {
        const eb = document.createElement('div'); eb.className = 'muted'; eb.style.fontSize = '11px'; eb.style.marginTop = '3px';
        eb.textContent = '服务端证据：' + ((a.evidenceBrief.topRules || []).join(', ') || a.evidenceBrief.rule || '-') +
          ' · ' + (a.evidenceBrief.score || 0) + ' 分' + (a.evidenceBrief.tier ? ' · ' + a.evidenceBrief.tier : '') +
          (a.evidenceBrief.reviewRequired ? ' · 需复核' : '') + (a.evidenceBrief.lagDegraded ? ' · 卡顿降级' : '') +
          ' · ' + (a.evidenceBrief.platform || 'Unknown') +
          ' · 轨迹 ' + (a.evidenceBrief.tracePoints || 0) + ' 点 · 方块 ' + (a.evidenceBrief.blockSnapshots || 0) + ' 组';
        td3.appendChild(eb);
      }
      tr.appendChild(td3);
      const td4 = document.createElement('td'); td4.className = 'ap-text'; td4.textContent = a.appealText || ''; tr.appendChild(td4);
      const td5 = document.createElement('td'); td5.textContent = a.contact || '-'; tr.appendChild(td5);
      const td6 = document.createElement('td');
      const [label, cls] = appealStateInfo(a);
      const lb = document.createElement('span'); lb.className = 'label ' + cls; lb.textContent = label; td6.appendChild(lb); tr.appendChild(td6);
      const td7 = document.createElement('td'); td7.className = 'nowrap';
      if (a.hasEvidence) {
        const eb = document.createElement('button'); eb.className = 'btn btn-default appeal-btn'; eb.textContent = '服务端证据';
        eb.title = '查看该封禁的移动轨迹、周围方块与检测上下文';
        eb.onclick = () => openEvidence(a.banId, a.player);
        td7.appendChild(eb);
      }
      if (a.effectiveStatus === 'open') {
        const ab = document.createElement('button'); ab.className = 'btn btn-primary appeal-btn'; ab.textContent = '通过并解封';
        ab.title = '申诉通过：自动解封该记录并关闭工单（累计规则申诉统计；如启用自动降级可能调整默认处罚）';
        ab.onclick = async () => {
          if (!confirm('确认申诉通过？将自动解封 ' + a.player + ' 的封禁记录并关闭工单')) return;
          try {
            const j = await api('/api/admin/appeals', { method: 'POST', body: JSON.stringify({ id: a.id, action: 'approve' }) });
            alert('已通过并关闭工单' + (j.unban ? '，已解封 ' + (j.unban.name || '') : '（对应封禁已不在生效中）') +
              (j.downgraded ? '\n策略自动降级：' + (j.downgraded.reason || '') : ''));
            loadAppeals(); loadReview();
          } catch (e) { alert(e.message); }
        };
        td7.appendChild(ab);
        const hb = document.createElement('button'); hb.className = 'btn btn-default appeal-btn'; hb.textContent = '标记已处理'; hb.style.marginLeft = '6px'; hb.style.marginLeft = a.hasEvidence ? '6px' : '0';
        hb.onclick = async () => {
          if (!confirm('确认把 ' + a.player + ' 的工单标记为已处理？')) return;
          try { await api('/api/admin/appeals', { method: 'POST', body: JSON.stringify({ id: a.id, action: 'handle' }) }); loadAppeals(); }
          catch (e) { alert(e.message); }
        };
        td7.appendChild(hb);
      }
      const db = document.createElement('button'); db.className = 'btn btn-danger appeal-btn'; db.textContent = '删除'; db.style.marginLeft = '6px';
      db.onclick = async () => {
        if (!confirm('确认删除 ' + a.player + ' 的这条工单？')) return;
        try { await api('/api/admin/appeals', { method: 'POST', body: JSON.stringify({ id: a.id, action: 'delete' }) }); loadAppeals(); }
        catch (e) { alert(e.message); }
      };
      td7.appendChild(db); tr.appendChild(td7);
      tb.appendChild(tr);
    }
  } catch (e) { }
}

function reviewActionLabel(rev) {
  if (!rev) return '';
  const m = { pending: '待复核', maintained: '已维持', unbanned: '已解封', downgraded: '已降级', rule_changed: '已改规则', false_positive: '标记误报' };
  return m[rev.status] || rev.status || '';
}
async function loadReview() {
  if (!AKEY) return;
  const tb = $('reviewRows'); if (!tb) return;
  try {
    const j = await api('/api/admin/review');
    const s = j.summary || { pending: 0, high: 0, normal: 0, overdue: 0 };
    $('navReviewCount').textContent = String(s.pending || 0);
    $('reviewSummary').textContent = '· 待复核 ' + (s.pending || 0) + '（优先 ' + (s.high || 0) + ' · 普通 ' + (s.normal || 0) + ' · 超时 ' + (s.overdue || 0) + '）';
    tb.innerHTML = '';
    const items = j.items || [];
    $('reviewEmpty').style.display = items.length ? 'none' : '';
    for (const it of items) {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td'); td1.className = 'nowrap'; td1.textContent = fmt(it.createdAt); tr.appendChild(td1);
      const td2 = document.createElement('td'); td2.textContent = it.name || ''; tr.appendChild(td2);
      const td3 = document.createElement('td');
      td3.textContent = (it.ruleId ? '[' + it.ruleId + '] ' : '') + (it.reason || '');
      if (it.evidenceBrief) {
        const d = document.createElement('div'); d.className = 'muted'; d.style.fontSize = '11px'; d.style.marginTop = '3px';
        d.textContent = (it.evidenceBrief.tier || '') + ' · ' + (it.evidenceBrief.score || 0) + ' 分 · ' + (it.evidenceBrief.platform || 'Unknown') + ' · 轨迹 ' + (it.evidenceBrief.tracePoints || 0) + ' 点';
        td3.appendChild(d);
      }
      tr.appendChild(td3);
      const td4 = document.createElement('td'); td4.className = 'nowrap';
      td4.textContent = it.expiresAt ? fmt(it.expiresAt) : '永久'; tr.appendChild(td4);
      const td5 = document.createElement('td'); td5.className = 'nowrap';
      td5.textContent = (it.review.priority === 'high' ? '高优先 · ' : '普通 · ') + fmt(it.review.deadlineAt) + (it.overdue ? '（已超时）' : '');
      if (it.overdue) td5.style.color = 'var(--sf-error, #c0392b)';
      tr.appendChild(td5);
      const td6 = document.createElement('td');
      if (it.hasEvidence) {
        const eb = document.createElement('button'); eb.className = 'btn btn-default appeal-btn'; eb.textContent = '服务端证据';
        eb.onclick = () => openEvidence(it.id, it.name);
        td6.appendChild(eb);
      } else td6.textContent = '-';
      tr.appendChild(td6);
      const td7 = document.createElement('td'); td7.className = 'nowrap';
      const mk = (label, cls, fn) => { const b = document.createElement('button'); b.className = 'btn ' + cls + ' appeal-btn'; b.textContent = label; b.style.margin = '0 4px 4px 0'; b.onclick = fn; return b; };
      const doAct = async (action, extra, okMsg) => {
        try {
          const r = await api('/api/admin/review', { method: 'POST', body: JSON.stringify(Object.assign({ id: it.id, action }, extra || {})) });
          alert((okMsg || '已处理') + (r.downgraded ? '\n规则自动降级：' + (r.downgraded.reason || '') : ''));
          loadReview(); loadList();
        } catch (e) { alert(e.message); }
      };
      td7.appendChild(mk('维持', 'btn-default', () => doAct('maintain', {}, '已维持原封禁')));
      td7.appendChild(mk('解封', 'btn-primary', () => { if (confirm('确认提前解封 ' + it.name + '？')) doAct('unban', {}, '已解封'); }));
      td7.appendChild(mk('降级', 'btn-default', () => { const v = prompt('降级为多少分钟？(1440=1天, 60=1小时)', '1440'); if (v && Number(v) > 0) doAct('downgrade', { minutes: Number(v) }, '已降级为 ' + Number(v) + ' 分钟'); }));
      td7.appendChild(mk('改规则', 'btn-default', () => { const r = prompt('改判为哪条规则 id？', it.ruleId || ''); if (r && r.trim()) doAct('change_rule', { rule: r.trim() }, '已改规则为 ' + r.trim()); }));
      td7.appendChild(mk('标记误报', 'btn-danger', () => { if (confirm('确认标记为误报？会累计该规则误报统计（如启用自动降级可能调整默认处罚）')) doAct('false_positive', {}, '已标记误报'); }));
      tr.appendChild(td7);
      tb.appendChild(tr);
    }
  } catch (e) { }
}
$('logoutBtn').onclick = () => {
  AKEY = ''; localStorage.removeItem('bb_admin'); $('navAppealCount').textContent = '0'; $('navReviewCount').textContent = '0'; setAdminUi(); loadList();
};

$('loginBtn').onclick = async () => {
  AKEY = $('akey').value.trim(); $('loginMsg').textContent = '';
  if (!AKEY) { $('loginMsg').textContent = '请输入密钥'; return; }
  try {
    await api('/api/admin/list?q=');
    localStorage.setItem('bb_admin', AKEY);
    setTimeout(function () { autoVideoTick(true); }, 600);
    $('akey').value = '';
    setAdminUi();
    if (location.hash !== '#/bans') location.hash = '#/bans';
    loadList();
    refreshAppeals(true);
    loadReview();
  } catch (e) { $('loginMsg').textContent = '登录失败：' + e.message; AKEY = ''; }
};

$('searchForm').onsubmit = (ev) => { ev.preventDefault(); Q = $('q').value.trim(); loadList(); };
$('bdur').onchange = () => { $('customBox').classList.toggle('hide', $('bdur').value !== '-1'); };
$('banBtn').onclick = async () => {
  const name = $('bname').value.trim(); const reason = $('breason').value.trim();
  if (!name) { $('banMsg').textContent = '玩家名必填'; return; }
  let mins = Number($('bdur').value === '-1' ? $('bmins').value : $('bdur').value);
  if ($('bdur').value === '-1' && !(mins > 0)) { $('banMsg').textContent = '自定义分钟需 > 0'; return; }
  $('banMsg').textContent = '';
  try {
    const res = await api('/api/admin/ban', { method: 'POST', body: JSON.stringify({ name, reason, durationMinutes: mins, by: $('bby').value.trim() || '控制台', banMachine: $('banHwid').checked }) });
    $('bname').value = ''; $('breason').value = ''; $('banHwid').checked = false;
    if (res.machineBan) {
      if (res.machineBan.code) { $('banMsg').style.color = 'var(--sf-primary-600, #3c763d)'; $('banMsg').textContent = '已同时封禁机器码 ' + res.machineBan.masked + '（解封记录时自动解除）'; }
      else { $('banMsg').style.color = 'var(--sf-warning, #8a6d3b)'; $('banMsg').textContent = res.machineBan.warning || '未找到机器码记录'; }
    }
    loadList();
  } catch (e) { $('banMsg').style.color = ''; $('banMsg').textContent = e.message; }
};

// ══ 巡查 / 举报（账号密码与 Minecraft 账号不绑定；管理员可直接用，普通玩家权重 1）══════════════
let PT_TOKEN = '';
try { PT_TOKEN = localStorage.getItem('bb_pt_token') || ''; } catch (e) { }
let PT_ME = null;
let PT_LIVE = { player: '', timer: null };
let PT_TYPES = [];
let PT_REC = { player: '', frames: [] };
let PT_RV = { id: '', item: null, videoOk: false };

function ptHeaders(extra) {
  const h = Object.assign({ 'Content-Type': 'application/json' }, extra || {});
  if (PT_TOKEN) h['X-User-Token'] = PT_TOKEN;
  if (AKEY) h['X-Admin-Key'] = AKEY;
  return h;
}
async function ptFetch(path, opts) {
  const r = await fetch(path, opts || {});
  const j = await r.json().catch(() => ({}));
  return { r, j };
}
async function ptApi(path, opts) {
  opts = opts || {};
  opts.headers = ptHeaders(opts.headers);
  const r = await fetch(path, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}
async function ptLoadTypes() {
  try {
    const res = await ptFetch('/api/patrol/types', { headers: ptHeaders() });
    PT_TYPES = (res.j && Array.isArray(res.j.categories)) ? res.j.categories : [];
  } catch (e) { PT_TYPES = []; }
  ptFillTypeSelect($('ptLiveType'), '');
}
function ptTypeOptionsHtml(keep) {
  const out = [];
  if (AKEY) {
    PT_TYPES.forEach((x) => {
      out.push('<optgroup label="' + escHtml(x.cat) + '">');
      out.push('<option value="' + escHtml(x.cat) + '"' + (keep === x.cat ? ' selected' : '') + '>' + escHtml(x.cat) + '（只选分类）</option>');
      (x.details || []).forEach((d) => {
        const v = x.cat + '|' + d;
        out.push('<option value="' + escHtml(v) + '"' + (keep === v ? ' selected' : '') + '>' + escHtml(x.cat) + ' · ' + escHtml(d) + '</option>');
      });
      out.push('</optgroup>');
    });
  } else {
    PT_TYPES.forEach((x) => {
      out.push('<option value="' + escHtml(x.cat) + '"' + (keep === x.cat ? ' selected' : '') + '>' + escHtml(x.cat) + '</option>');
    });
  }
  return out.join('');
}
function ptFillTypeSelect(sel, keep) {
  if (!sel) return;
  sel.innerHTML = ptTypeOptionsHtml(keep || sel.value || '');
  if (keep) sel.value = keep;
}
function ptPicksFromSelect(sel) {
  const out = [];
  if (sel && sel.options) {
    Array.prototype.slice.call(sel.options).forEach((o) => {
      if (!o.selected) return;
      const t = ptSplitType(o.value);
      out.push({ cat: t.type || '异常行为', detail: (AKEY && t.detail) ? t.detail : '' });
    });
  }
  if (!out.length) out.push({ cat: '异常行为', detail: '' });
  return out;
}
function ptSplitType(v) {
  const raw = String(v || '');
  const i = raw.indexOf('|');
  if (i < 0) return { type: raw, detail: '' };
  return { type: raw.slice(0, i), detail: raw.slice(i + 1) };
}

async function ptRefreshMe() {
  try {
    const r = await fetch('/api/auth/me', { headers: ptHeaders() });
    const j = await r.json();
    PT_ME = (j && j.logged) ? { user: j.user, role: j.role, weight: (j.weight == null ? 1 : j.weight), streak: j.streak || 0, correct: j.correct || 0, wrong: j.wrong || 0 } : null;
  } catch (e) { PT_ME = null; }
  ptRenderWho();
}
function ptRenderWho() {
  const el = $('ptWho'); if (!el) return;
  if (AKEY) el.textContent = '管理员已登录（巡查权限：管理员，举报/投票权重 5）' + (PT_ME ? ' · 同时登录巡查账号 ' + PT_ME.user : '');
  else if (PT_ME) el.textContent = '已登录巡查账号：' + PT_ME.user + '（普通玩家，当前判定权重 ' + (PT_ME.weight == null ? 1 : PT_ME.weight) + ' · 连续正确 ' + (PT_ME.streak > 0 ? PT_ME.streak : 0) + '/3 · 连续错误 ' + (PT_ME.streak < 0 ? -PT_ME.streak : 0) + '/3 · 正确 ' + (PT_ME.correct || 0) + ' 次 / 错误 ' + (PT_ME.wrong || 0) + ' 次）';
  else el.textContent = '未登录巡查账号（账号密码与 Minecraft 账号不绑定；可注册普通玩家账号举报与巡查）';
  const ob = $('ptOutBtn'); if (ob) ob.classList.toggle('hide', !PT_ME);
}
async function ptLogin(reg) {
  const u = $('ptUser').value.trim(), p = $('ptPass').value;
  $('ptAuthMsg').textContent = '';
  if (!u || !p) { $('ptAuthMsg').textContent = '请输入用户名和密码'; return; }
  try {
    const j = await ptApi(reg ? '/api/auth/register' : '/api/auth/login', { method: 'POST', body: JSON.stringify({ user: u, pass: p }) });
    PT_TOKEN = j.token || '';
    PT_ME = { user: j.user, role: j.role || 'player', weight: (j.weight == null ? 1 : j.weight), streak: 0, correct: 0, wrong: 0 };
    try { localStorage.setItem('bb_pt_token', PT_TOKEN); } catch (e) { }
    $('ptPass').value = '';
    ptRenderWho();
    loadPatrol();
  } catch (e) { $('ptAuthMsg').textContent = e.message; }
}
function ptLogout() {
  PT_TOKEN = ''; PT_ME = null;
  try { localStorage.removeItem('bb_pt_token'); } catch (e) { }
  ptRenderWho();
  loadPatrol();
}
async function ptSubmitReport() {
  const name = $('ptTarget').value.trim(), reason = $('ptReason').value.trim();
  $('ptReportMsg').textContent = '';
  if (!name || !reason) { $('ptReportMsg').textContent = '请填写被举报玩家与原因'; return; }
  try {
    const j = await ptApi('/api/report', { method: 'POST', body: JSON.stringify({ player: name, reason: reason }) });
    $('ptReportMsg').style.color = 'var(--sf-primary-600, #3c763d)';
    $('ptReportMsg').textContent = '已送入巡查队列（本次权重 +' + (j.weight || 1) + '）';
    $('ptReason').value = '';
    loadPatrol();
  } catch (e) {
    $('ptReportMsg').style.color = '';
    $('ptReportMsg').textContent = e.message;
  }
}
function ptEntryText(e) {
  const bits = [];
  if (e.systemRules && e.systemRules.length) bits.push('系统: ' + e.systemRules.join(' / '));
  (e.reports || []).slice(-6).forEach((r) => bits.push((r.role === 'admin' ? '管理员 ' : '玩家 ') + r.by + ': ' + r.reason));
  const w = e.weights || {};
  if (w.system) bits.push('系统权重 ' + w.system + ' · 管理员 ' + (w.admin || 0) + ' · 玩家 ' + (w.player || 0));
  return bits.join('\n');
}
function ptVerdictText(e) {
  const v = e.verdicts || {};
  const lines = ['违规 ' + (v.cheat || 0) + ' · 无违规 ' + (v.clean || 0)];
  const pv = e.playerVoteCounts || (e.catVoters ? Object.fromEntries(Object.keys(e.catVoters).map((k) => [k, (e.catVoters[k] || []).length])) : {});
  const pvCats = Object.keys(pv);
  if (pvCats.length) lines.push('玩家判违规权重（同分类需 ≥3）: ' + pvCats.map((c) => c + ' ' + pv[c] + '/3').join(' / '));
  const tw = e.typeWeights || {};
  const cats = Object.keys(tw);
  if (cats.length) lines.push('违规类型: ' + cats.map((c) => c + ' ' + tw[c]).join(' / '));
  if (AKEY && e.detailWeights) {
    const ds = Object.keys(e.detailWeights);
    if (ds.length) lines.push('细节: ' + ds.map((d) => d + ' ' + e.detailWeights[d]).join(' / '));
  }
  return lines.join('\n');
}
async function loadPatrol() {
  const tb = $('ptQueueRows'); if (!tb) return;
  if (!PT_ME) await ptRefreshMe();
  if (!PT_TYPES.length) await ptLoadTypes();
  tb.innerHTML = '';
  const empty = $('ptQueueEmpty');
  if (!AKEY && !PT_TOKEN) {
    if (empty) { empty.style.display = ''; empty.textContent = '登录巡查账号或管理员登录后可查看巡查队列'; }
    return;
  }
  try {
    const res = await ptFetch('/api/patrol/list', { headers: ptHeaders() });
    const j = res.j;
    if (!res.r.ok || j.ok === false) {
      if (empty) { empty.style.display = ''; empty.textContent = '请先登录巡查账号（' + (j.error || res.r.status) + '）'; }
      return;
    }
    const items = j.items || [];
    if (empty) { empty.style.display = items.length ? 'none' : ''; empty.textContent = '暂无巡查对象'; }
    if (AKEY) { try { loadPatrolReviews(); loadClientReviews(); } catch (eR2) { } }
    for (const e of items) {
      const tr = document.createElement('tr');
      const tdN = document.createElement('td'); tdN.textContent = e.name || ''; tr.appendChild(tdN);
      const tdW = document.createElement('td'); tdW.textContent = String(e.totalWeight || 0); tr.appendChild(tdW);
      const tdR = document.createElement('td'); tdR.className = 'ap-text'; tdR.textContent = ptEntryText(e); tr.appendChild(tdR);
      const tdV = document.createElement('td'); tdV.className = 'ap-text';
      tdV.style.whiteSpace = 'pre-wrap'; tdV.textContent = ptVerdictText(e);
      tr.appendChild(tdV);
      const tdA = document.createElement('td'); tdA.className = 'nowrap';
      const mk = (label, cls, fn) => {
        const b = document.createElement('button'); b.className = 'btn ' + cls + ' appeal-btn'; b.textContent = label;
        b.style.margin = '0 4px 4px 0'; b.onclick = fn; return b;
      };
      tdA.appendChild(mk('第一视角巡查', 'btn-primary', () => ptStartLive(e.name)));
      const sel = document.createElement('select');
      sel.className = 'form-control'; sel.multiple = true; sel.size = 3; sel.title = '违规类型（可多选，Ctrl/Shift 多选）';
      sel.style.cssText = 'max-width:215px;display:inline-block;margin:0 4px 4px 0;padding:4px 6px;font-size:12px;vertical-align:top;';
      sel.innerHTML = ptTypeOptionsHtml('');
      tdA.appendChild(sel);
      tdA.appendChild(mk('判违规', 'btn-danger', () => ptVerdict(e.name, 'cheat', sel)));
      tdA.appendChild(mk('判无违规', 'btn-default', () => ptVerdict(e.name, 'clean', '')));
      if (AKEY) tdA.appendChild(mk('封禁', 'btn-danger', async () => {
        if (!confirm('永久封禁巡查对象 ' + e.name + '？')) return;
        try {
          await api('/api/admin/ban', { method: 'POST', body: JSON.stringify({ name: e.name, reason: '巡查确认外挂', durationMinutes: 0, by: $('ptWho') ? '巡查管理员' : '控制台' }) });
          alert('已封禁 ' + e.name);
          loadPatrol(); loadList();
        } catch (err) { alert(err.message); }
      }));
      tr.appendChild(tdA);
      tb.appendChild(tr);
    }
  } catch (e) {
    if (empty) { empty.style.display = ''; empty.textContent = '加载失败：' + e.message; }
  }
}
async function ptVerdict(name, verdict, typeVal) {
  try {
    const body = { player: name, verdict: verdict };
    let picks = [];
    if (verdict === 'cheat') {
      if (typeVal && typeVal.options) picks = ptPicksFromSelect(typeVal);
      else { const t = ptSplitType(typeVal || ''); picks = [{ cat: t.type || '异常行为', detail: (AKEY && t.detail) ? t.detail : '' }]; }
      body.picks = picks;
    }
    const j = await ptApi('/api/patrol/verdict', { method: 'POST', body: JSON.stringify(body) });
    const pickTxt = picks.map((p) => p.cat + (p.detail ? '·' + p.detail : '')).join(' + ');
    let tip = (verdict === 'cheat' ? ('判违规（' + pickTxt + '）') : '判无违规') + ' 已记录，本次权重 ' + (j.weight || 1);
    if (verdict === 'cheat') {
      if (j.banned) tip += ' · 管理员判定：已直接封禁';
      else if (j.kicked) tip += ' · 已实时踢出该玩家';
      if (j.reviewId && !j.banned) tip += ' · 已送入复核列表';
      if (j.needVotes) tip += ' · 还需 ' + j.needVotes + ' 位普通玩家同分类判定才触发';
      const lv0 = $('ptLiveVerdictMsg'); if (lv0 && PT_LIVE.player === name) lv0.textContent = tip + '，正在生成巡查 MP4…';
      if (j.reviewId) {
        let uploaded = false;
        try {
          if (PT_REC.player && PT_REC.player.toLowerCase() === String(name).toLowerCase() && PT_REC.frames.length >= 2) {
            const blob = await encodePatrolMp4(PT_REC.frames, name);
            if (blob.size <= 4800000) {
              const b64 = await ptBlobToBase64(blob);
              await ptApi('/api/patrol/review/video', { method: 'POST', body: JSON.stringify({ id: j.reviewId, videoBase64: b64 }) });
              uploaded = true; tip += ' · 巡查 MP4 已上传（' + Math.round(blob.size / 1024) + 'KB）';
            } else tip += ' · 巡查 MP4 过大未上传（' + Math.round(blob.size / 1024) + 'KB）';
          } else tip += ' · 本次未在巡查画面中观看，未生成 MP4';
        } catch (eVid) { tip += ' · 巡查 MP4 生成/上传失败：' + eVid.message; }
      }
    }
    const lv = $('ptLiveVerdictMsg'); if (lv && PT_LIVE.player === name) lv.textContent = tip;
    alert(tip);
    loadPatrol();
    if (AKEY) loadPatrolReviews();
  } catch (e) { alert(e.message); }
}
function ptStartLive(name) {
  if (!AKEY && !PT_TOKEN) { alert('请先登录巡查账号'); return; }
  PT_LIVE.player = name;
  $('ptLiveCard').classList.remove('hide');
  $('ptLiveTitle').textContent = '第一视角实时巡查 · ' + name;
  PT_REC = { player: name, frames: [] };
  if (!PT_TYPES.length) ptLoadTypes(); else ptFillTypeSelect($('ptLiveType'), '');
  if ($('ptLiveVerdictMsg')) $('ptLiveVerdictMsg').textContent = '';
  $('ptLiveStatus').textContent = '正在请求实时画面…（需要目标在线，且服务器已加载新版巡查脚本）';
  ptFetch('/api/patrol/watch', { method: 'POST', headers: ptHeaders(), body: JSON.stringify({ player: name }) }).catch(() => { });
  if (PT_LIVE.timer) clearInterval(PT_LIVE.timer);
  PT_LIVE.timer = setInterval(ptPollLive, 1000);
  ptPollLive();
  try { $('ptLiveCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { }
}
function ptStopLive() {
  if (PT_LIVE.timer) { clearInterval(PT_LIVE.timer); PT_LIVE.timer = null; }
  PT_LIVE.player = '';
  ptFetch('/api/patrol/watch', { method: 'POST', headers: ptHeaders(), body: JSON.stringify({ player: '' }) }).catch(() => { });
  const c = $('ptLiveCard'); if (c) c.classList.add('hide');
}
async function ptPollLive() {
  if (!PT_LIVE.player) return;
  const res = await ptFetch('/api/patrol/live?player=' + encodeURIComponent(PT_LIVE.player), { headers: ptHeaders() });
  const j = res.j || {};
  if (!res.r.ok || j.ok === false) { $('ptLiveStatus').textContent = '实时画面不可用：' + (j.error || res.r.status); return; }
  if (!j.player) {
    $('ptLiveStatus').textContent = j.fresh ? ('等待目标上线 / 采样中…（巡查已开启，' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + '）') : '暂无实时数据：目标可能不在线，或服务器巡查脚本尚未更新生效';
    return;
  }
  $('ptLiveStatus').textContent = '实时画面 · ' + PT_LIVE.player + ' · ' + new Date().toLocaleTimeString('zh-CN', { hour12: false }) + ' · 数据 ' + (j.fresh ? '实时' : '延迟');
  try {
    if (PT_REC.player && PT_REC.player.toLowerCase() === String(PT_LIVE.player).toLowerCase()) {
      const p = j.player;
      PT_REC.frames.push({ t: Date.now(), x: Number(p.x) || 0, y: Number(p.y) || 0, z: Number(p.z) || 0, yaw: Number(p.yaw) || 0, pitch: Number(p.pitch) || 0, g: !!p.g });
      if (PT_REC.frames.length > 600) PT_REC.frames.shift();
    }
  } catch (eRec) { }
  ptDrawFirstPerson(j.player);
}
function ptDrawFP(c, W, H, p) {
  const yaw = (Number(p.yaw) || 0) * Math.PI / 180, pitch = (Number(p.pitch) || 0) * Math.PI / 180;
  const horizon = H * 0.5 + Math.tan(Math.max(-1.2, Math.min(1.2, pitch))) * H * 0.55;
  const sky = c.createLinearGradient(0, 0, 0, Math.max(0, horizon));
  sky.addColorStop(0, '#4a90d9'); sky.addColorStop(1, '#bfe3ff');
  c.fillStyle = sky; c.fillRect(0, 0, W, Math.max(0, horizon));
  const gnd = c.createLinearGradient(0, Math.max(0, horizon), 0, H);
  gnd.addColorStop(0, '#6aa84f'); gnd.addColorStop(1, '#2f5d24');
  c.fillStyle = gnd; c.fillRect(0, Math.max(0, horizon), W, H - Math.max(0, horizon));
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, horizon); c.lineTo(W, horizon); c.stroke();
  c.save(); c.beginPath(); c.rect(0, horizon, W, H - horizon); c.clip();
  c.strokeStyle = 'rgba(0,0,0,.18)';
  const off = ((yaw / (Math.PI / 2)) % 1 + 1) % 1;
  for (let k = -6; k <= 6; k++) {
    const tt = k + off, x0 = W / 2 + tt * (W / 8), x1 = W / 2 + tt * (W / 0.9);
    c.beginPath(); c.moveTo(W / 2 + (x0 - W / 2) * 0.12, horizon); c.lineTo(x1, H); c.stroke();
  }
  for (let k = 1; k <= 7; k++) {
    const yy = horizon + (H - horizon) * (k / 7) * (k / 7);
    c.beginPath(); c.moveTo(0, yy); c.lineTo(W, yy); c.stroke();
  }
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(W / 2 - 12, H / 2); c.lineTo(W / 2 + 12, H / 2); c.moveTo(W / 2, H / 2 - 12); c.lineTo(W / 2, H / 2 + 12); c.stroke();
  c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(W / 2 - 190, 14, 380, 26);
  c.fillStyle = '#fff'; c.font = '14px Consolas, "JetBrains Mono", monospace'; c.textAlign = 'center';
  const deg = ((Math.round((Number(p.yaw) || 0)) % 360) + 360) % 360;
  c.fillText('yaw ' + deg.toFixed(0) + '° · pitch ' + (Number(p.pitch) || 0).toFixed(1) + '°', W / 2, 32);
  const lines = [
    '玩家: ' + p.n,
    'XYZ: ' + Number(p.x).toFixed(2) + ' / ' + Number(p.y).toFixed(2) + ' / ' + Number(p.z).toFixed(2),
    '地面: ' + (p.g ? '是' : '否（空中/飞行）'),
    '视角: yaw ' + Number(p.yaw).toFixed(1) + '°  pitch ' + Number(p.pitch).toFixed(1) + '°',
  ];
  c.textAlign = 'left'; c.font = '15px Consolas, "JetBrains Mono", monospace';
  c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(16, H - 16 - lines.length * 22, 360, lines.length * 22 + 8);
  c.fillStyle = '#e2e8f0';
  lines.forEach((t, i2) => c.fillText(t, 24, H - 16 - (lines.length - 1 - i2) * 22 - 4));
}
function ptDrawFirstPerson(p) {
  const cv = $('ptCanvas'); if (!cv || !cv.getContext) return;
  ptDrawFP(cv.getContext('2d'), cv.width, cv.height, p);
}
function ptLerpFrame(frames, t) {
  if (!frames.length) return null;
  if (t <= frames[0].t) return frames[0];
  if (t >= frames[frames.length - 1].t) return frames[frames.length - 1];
  let lo = 0, hi = frames.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (frames[mid].t <= t) lo = mid; else hi = mid; }
  const A = frames[lo], B = frames[hi], k = (t - A.t) / Math.max(1, B.t - A.t);
  return { x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, z: A.z + (B.z - A.z) * k, yaw: A.yaw + (B.yaw - A.yaw) * k, pitch: A.pitch + (B.pitch - A.pitch) * k, g: k < 0.5 ? A.g : B.g };
}
async function encodePatrolMp4(frames, player) {
  frames = (frames || []).filter((f) => f && Number.isFinite(Number(f.t)));
  if (frames.length < 2) throw new Error('录像帧不足，无法生成 MP4');
  const hasWebCodecs = typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined' && typeof window.Mp4Muxer !== 'undefined' && window.Mp4Muxer && typeof Mp4Muxer.Muxer === 'function' && typeof Mp4Muxer.ArrayBufferTarget === 'function';
  if (!hasWebCodecs) throw new Error('当前浏览器不支持 WebCodecs / mp4-muxer，无法生成巡查 MP4');
  const FPS = 12, rw = 640, rh = 360;
  const span = Math.max(1000, Math.min(60000, frames[frames.length - 1].t - frames[0].t));
  const count = Math.max(2, Math.min(720, Math.round(span / 1000 * FPS)));
  const rc = document.createElement('canvas'); rc.width = rw; rc.height = rh;
  const rx = rc.getContext('2d');
  const codecs = ['avc1.42001f', 'avc1.42E01E', 'avc1.4D401F'];
  let cfg = null;
  for (const c of codecs) {
    try {
      const sup = await VideoEncoder.isConfigSupported({ codec: c, width: rw, height: rh, bitrate: 380000, framerate: FPS });
      if (sup && sup.supported) { cfg = { codec: c, width: rw, height: rh, bitrate: 380000, framerate: FPS }; break; }
    } catch (e) { }
  }
  if (!cfg) throw new Error('当前浏览器没有可用的 H.264 编码器');
  const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width: rw, height: rh, frameRate: FPS }, fastStart: 'in-memory' });
  let encErr = null;
  const encoder = new VideoEncoder({ output: function (chunk, meta) { try { muxer.addVideoChunk(chunk, meta); } catch (eM) { } }, error: function (e) { encErr = e; } });
  encoder.configure(cfg);
  const frameUs = Math.round(1000000 / FPS);
  try {
    for (let i = 0; i < count; i++) {
      if (encErr) throw encErr;
      const t = frames[0].t + (i / (count - 1)) * (frames[frames.length - 1].t - frames[0].t);
      const p = ptLerpFrame(frames, t) || {};
      ptDrawFP(rx, rw, rh, Object.assign({ n: player }, p));
      const vf = new VideoFrame(rc, { timestamp: i * frameUs, duration: frameUs });
      encoder.encode(vf, { keyFrame: i % (FPS * 2) === 0 });
      vf.close();
      while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4));
      if (i % 6 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    await encoder.flush();
    if (encErr) throw encErr;
    try { encoder.close(); } catch (eC) { }
    muxer.finalize();
    const buf = muxer.target.buffer;
    if (!buf || !buf.byteLength) throw new Error('MP4 封装结果为空');
    return new Blob([buf], { type: 'video/mp4' });
  } catch (e) {
    try { if (encoder.state !== 'closed') encoder.close(); } catch (eC2) { }
    throw e;
  }
}
function ptBlobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => { const s = String(fr.result || ''); const i = s.indexOf(','); resolve(i >= 0 ? s.slice(i + 1) : s); };
    fr.onerror = () => reject(new Error('读取视频失败'));
    fr.readAsDataURL(blob);
  });
}
async function loadClientReviews() {
  const tb = $('ptCrRows'); if (!tb || !AKEY) return;
  const empty = $('ptCrEmpty');
  try {
    const res = await ptFetch('/api/admin/client-reviews', { headers: ptHeaders() });
    const j = res.j || {};
    if (!res.r.ok || j.ok === false) { if (empty) { empty.style.display = ''; empty.textContent = '加载失败：' + (j.error || res.r.status); } return; }
    const items = j.items || [];
    tb.innerHTML = '';
    if (empty) { empty.style.display = items.length ? 'none' : ''; empty.textContent = '暂无待审核的客户端上报'; }
    items.slice(0, 100).forEach((it) => {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td'); td1.className = 'nowrap'; td1.textContent = new Date(it.createdAt || it.updatedAt || 0).toLocaleString('zh-CN', { hour12: false }); tr.appendChild(td1);
      const td2 = document.createElement('td');
      td2.textContent = (it.player || '') + '\n' + String(it.machineCode || '').slice(0, 12) + '… · ' + (it.platform || '') + ' ' + (it.version || '');
      td2.style.whiteSpace = 'pre-wrap'; tr.appendChild(td2);
      const td3 = document.createElement('td'); td3.className = 'ap-text'; td3.style.whiteSpace = 'pre-wrap';
      const lines = [];
      if (it.rules && it.rules.length) lines.push('规则: ' + it.rules.join(', '));
      (it.processes || []).forEach((p) => lines.push('进程: ' + (p.name || '?') + ' · sha256 ' + String(p.sha256 || '').slice(0, 16) + '…' + (p.sha256 ? ' (' + p.sha256 + ')' : '')));
      lines.push('上报次数: ' + (it.count || 1));
      td3.textContent = lines.join('\n'); tr.appendChild(td3);
      const td4 = document.createElement('td'); td4.className = 'nowrap';
      td4.textContent = it.status === 'confirmed' ? '确认外挂' : (it.status === 'ignored' ? '已忽略（误报）' : '待审核'); tr.appendChild(td4);
      const td5 = document.createElement('td'); td5.className = 'nowrap';
      if (it.status === 'pending') {
        const mk = (label, cls, fn2) => { const b = document.createElement('button'); b.className = 'btn ' + cls + ' appeal-btn'; b.textContent = label; b.style.margin = '0 4px 4px 0'; b.onclick = fn2; return b; };
        td5.appendChild(mk('确认外挂（封禁+拉黑特征码）', 'btn-danger', () => decideClientReview(it.id, 'confirm')));
        td5.appendChild(mk('忽略（误报）', 'btn-default', () => decideClientReview(it.id, 'ignore')));
      } else td5.textContent = '已处理';
      tr.appendChild(td5);
      tb.appendChild(tr);
    });
  } catch (e) { if (empty) { empty.style.display = ''; empty.textContent = '加载失败：' + e.message; } }
}
async function decideClientReview(id, action) {
  if (!confirm(action === 'confirm' ? '确认该进程为外挂？将永久封禁该玩家+机器码，并把进程 SHA-256 写入外挂特征码库。' : '标记为误报？将忽略该进程并加入白名单，后续不再送审。')) return;
  try {
    const j = await ptApi('/api/admin/client-reviews/decide', { method: 'POST', body: JSON.stringify({ id: id, action: action }) });
    alert(action === 'confirm' ? ('审核成立：已封禁' + (j.banId ? '（' + j.banId + '）' : '') + '，已拉黑进程特征码 ' + (j.sigsAdded || 0) + ' 条') : '已标记为误报并忽略该进程（后续不再送审）');
    loadClientReviews(); loadPatrol();
    if (typeof loadList === 'function') loadList();
  } catch (e) { alert(e.message); }
}
async function loadPatrolReviews() {
  const tb = $('ptReviewRows'); if (!tb) return;
  if (!AKEY) return;
  const empty = $('ptReviewEmpty');
  try {
    const res = await ptFetch('/api/patrol/review/list', { headers: ptHeaders() });
    const j = res.j || {};
    if (!res.r.ok || j.ok === false) { if (empty) { empty.style.display = ''; empty.textContent = '加载失败：' + (j.error || res.r.status); } return; }
    const items = j.items || [];
    tb.innerHTML = '';
    if (empty) { empty.style.display = items.length ? 'none' : ''; empty.textContent = '暂无巡查复核单'; }
    items.forEach((it) => {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td'); td1.className = 'nowrap'; td1.textContent = new Date(it.createdAt || it.updatedAt || 0).toLocaleString('zh-CN', { hour12: false }); tr.appendChild(td1);
      const td2 = document.createElement('td'); td2.textContent = it.player || ''; tr.appendChild(td2);
      const td3 = document.createElement('td'); td3.className = 'ap-text';
      const cats = Object.keys(it.catWeights || {}).map((c) => c + ' ' + it.catWeights[c]);
      const dets = Object.keys(it.detailWeights || {}).map((d) => d + ' ' + it.detailWeights[d]);
      td3.textContent = '违规类型: ' + (cats.join(' / ') || '—') + '\n细节: ' + (dets.join(' / ') || '—');
      td3.style.whiteSpace = 'pre-wrap'; tr.appendChild(td3);
      const td4 = document.createElement('td'); td4.className = 'nowrap';
      const st = it.status === 'upheld' ? '成立' : (it.status === 'rejected' ? '不成立' : '待复核');
      td4.textContent = st + ' · ' + (it.hasVideo ? '有 MP4' : '无 MP4'); tr.appendChild(td4);
      const td5 = document.createElement('td'); td5.className = 'nowrap';
      const bView = document.createElement('button'); bView.className = 'btn btn-primary appeal-btn'; bView.textContent = '观看巡查 MP4 并判定'; bView.style.margin = '0 4px 4px 0';
      bView.onclick = () => openPatrolReview(it);
      td5.appendChild(bView);
      tr.appendChild(td5);
      tb.appendChild(tr);
    });
  } catch (e) { if (empty) { empty.style.display = ''; empty.textContent = '加载失败：' + e.message; } }
}
async function openPatrolReview(it) {
  PT_RV = { id: it.id, item: it, videoOk: false };
  $('ptRvTitle').textContent = '巡查复核 · ' + (it.player || '');
  $('ptRvInfo').textContent = '复核单 ' + it.id + ' · 违规类型: ' + Object.keys(it.catWeights || {}).map((c) => c + ' ' + it.catWeights[c]).join(' / ') + ' · 细节: ' + Object.keys(it.detailWeights || {}).map((d) => d + ' ' + it.detailWeights[d]).join(' / ') + ' · 状态: ' + it.status;
  $('ptRvMsg').textContent = '';
  $('ptRvWatched').checked = false;
  $('ptRvUphold').disabled = true; $('ptRvReject').disabled = true;
  const v = $('ptRvVideo');
  try { v.removeAttribute('src'); v.load(); } catch (e) { }
  $('ptReviewModal').classList.remove('hide');
  try {
    const res = await ptFetch('/api/patrol/review/video?id=' + encodeURIComponent(it.id), { headers: ptHeaders() });
    const j = res.j || {};
    if (!res.r.ok || j.ok === false || !j.b64) { $('ptRvMsg').textContent = '该复核单暂无巡查 MP4 录像：' + (j.error || ''); return; }
    const bin = atob(j.b64); const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    const blob = new Blob([arr], { type: 'video/mp4' });
    v.src = URL.createObjectURL(blob);
    PT_RV.videoOk = true;
    $('ptRvMsg').textContent = '已加载巡查 MP4（' + Math.round(blob.size / 1024) + 'KB）。请完整观看后再勾选下方确认。';
    ptSyncReviewButtons();
  } catch (e) { $('ptRvMsg').textContent = '加载巡查 MP4 失败：' + e.message; }
}
function ptSyncReviewButtons() {
  const ready = PT_RV.videoOk && $('ptRvWatched').checked && PT_RV.item && PT_RV.item.status === 'pending';
  $('ptRvUphold').disabled = !ready; $('ptRvReject').disabled = !ready;
}
async function decidePatrolReview(action) {
  if (!PT_RV.id) return;
  if (!$('ptRvWatched').checked) { $('ptRvMsg').textContent = '请先观看巡查 MP4 并勾选确认'; return; }
  if (!confirm(action === 'uphold' ? '确认复核成立 → 永久封禁该玩家？' : '确认复核不成立 → 驳回该复核单？')) return;
  try {
    const j = await ptApi('/api/patrol/review/decide', { method: 'POST', body: JSON.stringify({ id: PT_RV.id, action: action, watched: true }) });
    $('ptRvMsg').textContent = action === 'uphold' ? ('复核成立，已封禁' + (j.banId ? '（记录 ' + j.banId + '）' : '')) : '复核已驳回（不成立）';
    $('ptReviewModal').classList.add('hide');
    loadPatrolReviews();
    loadPatrol();
    if (typeof loadList === 'function') loadList();
  } catch (e) { $('ptRvMsg').textContent = e.message; }
}

if ($('ptLoginBtn')) {
  $('ptLoginBtn').onclick = () => ptLogin(false);
  $('ptRegBtn').onclick = () => ptLogin(true);
  $('ptOutBtn').onclick = ptLogout;
  $('ptReportBtn').onclick = ptSubmitReport;
  $('ptRefreshBtn').onclick = () => loadPatrol();
  $('ptLiveStop').onclick = ptStopLive;
  if ($('ptLiveCheat')) $('ptLiveCheat').onclick = () => { if (PT_LIVE.player) ptVerdict(PT_LIVE.player, 'cheat', $('ptLiveType')); };
  if ($('ptLiveClean')) $('ptLiveClean').onclick = () => { if (PT_LIVE.player) ptVerdict(PT_LIVE.player, 'clean', ''); };
  if ($('ptReviewRefresh')) $('ptReviewRefresh').onclick = () => loadPatrolReviews();
  if ($('ptCrRefresh')) $('ptCrRefresh').onclick = () => loadClientReviews();
  if ($('ptRvClose')) $('ptRvClose').onclick = () => $('ptReviewModal').classList.add('hide');
  if ($('ptRvWatched')) $('ptRvWatched').onchange = () => { if (PT_RV.videoOk) ptSyncReviewButtons(); };
  if ($('ptRvUphold')) $('ptRvUphold').onclick = () => decidePatrolReview('uphold');
  if ($('ptRvReject')) $('ptRvReject').onclick = () => decidePatrolReview('reject');
}

setAdminUi();
route();
