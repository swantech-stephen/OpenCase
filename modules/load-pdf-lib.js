// Function Module: loadPdfLib — loads pdf-lib (window.PDFLib) the first time something needs to write a PDF in the
// browser: stamping originals for a production, and Scanner's pages made into one PDF.
const PDF_LIB_URL = "https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js";
let pdfLibLoading = null;
window.loadPdfLib = function loadPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  return pdfLibLoading || (pdfLibLoading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = PDF_LIB_URL;
    script.onload = () => resolve(window.PDFLib);
    script.onerror = () => { pdfLibLoading = null; reject(new Error("pdf-lib didn't load")); };
    document.head.appendChild(script);
  }));
};
