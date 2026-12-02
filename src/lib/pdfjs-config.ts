/**
 * Shared PDF.js document options.
 *
 * CJK PDFs from CNKI and similar publishers often use CID fonts whose
 * character mappings are not embedded in the document. PDF.js needs its
 * bundled CMaps to decode those glyphs into searchable Unicode text.
 */
export function createPDFDocumentOptions(data: Uint8Array) {
  return {
    data,
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  };
}
