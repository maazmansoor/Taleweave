import jsPDF from 'jspdf';
import { saveAs } from 'file-saver';
import { Story } from '../types';

interface CapturedImage {
  imageData: string;
  type: 'cover' | 'spread' | 'backCover';
  pageIndex?: number;
}

export async function generateStoryPDFFromTemplate(
  story: Story,
  capturedImages: CapturedImage[]
): Promise<void> {
  const pdf = new jsPDF({
    orientation: 'landscape', // Landscape for two-page spreads
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  try {
    console.log('Starting PDF generation from template...');
    console.log(`Processing ${capturedImages.length} captured images`);

    if (capturedImages.length === 0) {
      throw new Error('No images provided. Please ensure the book is fully loaded.');
    }

    for (let i = 0; i < capturedImages.length; i++) {
      const { imageData, type } = capturedImages[i];
      
      console.log(`Adding ${type} to PDF (${i + 1}/${capturedImages.length})...`);

      if (!imageData || imageData === 'data:,') {
        throw new Error(`Invalid image data for ${type}`);
      }

      try {
        // Load image to get dimensions
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Failed to load image data'));
          img.src = imageData;
        });

        // Calculate dimensions to fit PDF page while maintaining aspect ratio
        const imageAspectRatio = img.width / img.height;
        const pdfAspectRatio = pageWidth / pageHeight;

        let imgWidth: number;
        let imgHeight: number;
        let imgX: number;
        let imgY: number;

        if (imageAspectRatio > pdfAspectRatio) {
          // Image is wider - fit to width
          imgWidth = pageWidth;
          imgHeight = pageWidth / imageAspectRatio;
          imgX = 0;
          imgY = (pageHeight - imgHeight) / 2;
        } else {
          // Image is taller - fit to height
          imgHeight = pageHeight;
          imgWidth = pageHeight * imageAspectRatio;
          imgX = (pageWidth - imgWidth) / 2;
          imgY = 0;
        }

        // Add new page (except for first element)
        if (i > 0) {
          pdf.addPage();
        }

        // Add the captured image to PDF
        pdf.addImage(imageData, 'PNG', imgX, imgY, imgWidth, imgHeight);
        
        console.log(`Added ${type} to PDF`);
      } catch (error) {
        console.error(`Error adding ${type} to PDF:`, error);
        throw new Error(`Failed to add ${type} to PDF: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    // Save PDF using file-saver for better reliability
    const fileName = `${story.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_storybook.pdf`;
    
    console.log('Attempting to save PDF:', fileName);
    
    try {
      // Convert PDF to blob and use file-saver
      const pdfBlob = pdf.output('blob');
      saveAs(pdfBlob, fileName);
      console.log('PDF saved successfully using file-saver:', fileName);
    } catch (saveError) {
      console.error('file-saver failed, trying direct save:', saveError);
      // Fallback method: use pdf.save() directly
      try {
        pdf.save(fileName);
        console.log('PDF saved using pdf.save() fallback:', fileName);
      } catch (fallbackError) {
        console.error('All save methods failed:', fallbackError);
        // Last resort: create download link manually
        try {
          const pdfBlob = pdf.output('blob');
          const url = URL.createObjectURL(pdfBlob);
          const link = document.createElement('a');
          link.href = url;
          link.download = fileName;
          link.style.display = 'none';
          document.body.appendChild(link);
          link.click();
          setTimeout(() => {
            if (document.body.contains(link)) {
              document.body.removeChild(link);
            }
            URL.revokeObjectURL(url);
          }, 200);
          console.log('PDF saved using manual link method:', fileName);
        } catch (manualError) {
          console.error('All save methods failed:', manualError);
          throw new Error('Failed to save PDF. Please check browser download permissions and try again.');
        }
      }
    }
  } catch (error) {
    console.error('Error generating PDF from template:', error);
    throw new Error(`Failed to generate PDF: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}
