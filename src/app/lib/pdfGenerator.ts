import jsPDF from 'jspdf';

interface StoryPage {
  text: string;
  imageUrl?: string;
}

interface Story {
  title: string;
  pages: StoryPage[];
  userImage?: string | null;
}

export async function generateStoryPDF(story: Story): Promise<void> {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 20;
  const contentWidth = pageWidth - 2 * margin;
  const contentHeight = pageHeight - 2 * margin;

  // Helper function to add image to PDF with better error handling
  const addImageToPDF = async (imageSrc: string, x: number, y: number, width: number, height: number): Promise<boolean> => {
    return new Promise((resolve) => {
      const img = new Image();
      
      // Set timeout for image loading
      const timeout = setTimeout(() => {
        console.warn('Image loading timeout');
        resolve(false);
      }, 10000); // 10 second timeout
      
      img.onload = () => {
        clearTimeout(timeout);
        try {
          // Convert to canvas for better compatibility with all image formats
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            const dataUrl = canvas.toDataURL('image/png');
            pdf.addImage(dataUrl, 'PNG', x, y, width, height);
            resolve(true);
          } else {
            // Fallback if canvas is not available
            let format: string = 'PNG';
            if (imageSrc.startsWith('data:image/jpeg') || imageSrc.startsWith('data:image/jpg')) {
              format = 'JPEG';
            } else if (imageSrc.startsWith('data:image/png')) {
              format = 'PNG';
            }
            pdf.addImage(img, format, x, y, width, height);
            resolve(true);
          }
        } catch (error) {
          console.error('Error adding image to PDF:', error);
          resolve(false);
        }
      };
      
      img.onerror = () => {
        clearTimeout(timeout);
        console.warn('Failed to load image');
        resolve(false);
      };
      
      // Handle data URLs
      img.src = imageSrc;
    });
  };

  // Helper function to add text with word wrapping
  const addWrappedText = (text: string, x: number, y: number, maxWidth: number, fontSize: number, lineHeight: number): number => {
    pdf.setFontSize(fontSize);
    const lines = pdf.splitTextToSize(text, maxWidth);
    let currentY = y;
    
    lines.forEach((line: string) => {
      if (currentY > pageHeight - margin - 10) {
        pdf.addPage();
        currentY = margin;
      }
      pdf.text(line, x, currentY);
      currentY += lineHeight;
    });
    
    return currentY;
  };

  try {
    console.log('Starting PDF generation for:', story.title);
    
    // Cover Page
    pdf.setFillColor(74, 59, 50); // Dark brown background
    pdf.rect(0, 0, pageWidth, pageHeight, 'F');
    
    // Add user image as background if available (subtle)
    if (story.userImage) {
      console.log('Adding user image to cover...');
      const imageAdded = await addImageToPDF(story.userImage, 0, 0, pageWidth, pageHeight);
      if (imageAdded) {
        // Add semi-transparent overlay for readability using lighter fill
        pdf.setFillColor(60, 50, 40);
        pdf.rect(0, 0, pageWidth, pageHeight, 'F');
      }
    }

    // Title
    pdf.setTextColor(255, 193, 7); // Amber color
    pdf.setFontSize(32);
    pdf.setFont('helvetica', 'bold');
    const titleLines = pdf.splitTextToSize(story.title, contentWidth);
    const titleY = pageHeight / 2 - (titleLines.length * 10);
    titleLines.forEach((line: string, index: number) => {
      const textWidth = pdf.getTextWidth(line);
      pdf.text(line, (pageWidth - textWidth) / 2, titleY + (index * 12));
    });

    // Subtitle
    pdf.setFontSize(14);
    pdf.setFont('helvetica', 'italic');
    pdf.setTextColor(255, 235, 200);
    pdf.text('A Tale Woven by Gemini', pageWidth / 2, pageHeight / 2 + 30, { align: 'center' });

    // Add new page for content
    pdf.addPage();

    // Story Pages
    for (let i = 0; i < story.pages.length; i++) {
      const page = story.pages[i];
      
      // Add new page for each story page
      if (i > 0) {
        pdf.addPage();
      }

      let currentY = margin;

      // Add page number
      pdf.setFontSize(10);
      pdf.setTextColor(128, 128, 128);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Page ${i + 1}`, pageWidth / 2, currentY, { align: 'center' });
      currentY += 15;

      // Add image if available
      if (page.imageUrl) {
        console.log(`Adding image for page ${i + 1}...`);
        const imageHeight = Math.min(contentHeight * 0.5, 100);
        const imageWidth = contentWidth * 0.8;
        const imageX = (pageWidth - imageWidth) / 2;
        
        const imageAdded = await addImageToPDF(page.imageUrl, imageX, currentY, imageWidth, imageHeight);
        if (imageAdded) {
          currentY += imageHeight + 15;
        } else {
          // Add placeholder text if image fails
          pdf.setFontSize(12);
          pdf.setTextColor(200, 200, 200);
          pdf.text('[Image could not be loaded]', imageX, currentY + 20);
          currentY += 30;
        }
      }

      // Add text
      pdf.setFontSize(14);
      pdf.setTextColor(0, 0, 0);
      pdf.setFont('times', 'normal');
      
      // Add drop cap effect
      const firstChar = page.text.charAt(0);
      const restText = page.text.slice(1);
      
      pdf.setFontSize(24);
      pdf.setFont('times', 'bold');
      pdf.setTextColor(139, 69, 19); // Brown color for drop cap
      pdf.text(firstChar, margin, currentY);
      
      const dropCapWidth = pdf.getTextWidth(firstChar);
      pdf.setFontSize(14);
      pdf.setFont('times', 'normal');
      pdf.setTextColor(0, 0, 0);
      
      currentY = addWrappedText(restText, margin + dropCapWidth + 2, currentY, contentWidth - dropCapWidth - 2, 14, 7);
    }

    // Back Cover
    pdf.addPage();
    pdf.setFillColor(74, 59, 50);
    pdf.rect(0, 0, pageWidth, pageHeight, 'F');
    
    pdf.setFontSize(36);
    pdf.setFont('helvetica', 'bold');
    pdf.setTextColor(255, 193, 7);
    pdf.text('The End', pageWidth / 2, pageHeight / 2, { align: 'center' });

    // Save PDF with multiple fallback methods
    const fileName = `${story.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_storybook.pdf`;
    
    console.log('Attempting to save PDF:', fileName);
    
    try {
      // Primary method: direct save
      pdf.save(fileName);
      console.log('PDF saved successfully using pdf.save():', fileName);
    } catch (saveError) {
      console.warn('pdf.save() failed, trying blob method:', saveError);
      // Fallback method: using blob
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
          document.body.removeChild(link);
          URL.revokeObjectURL(url);
        }, 100);
        console.log('PDF saved successfully using blob method:', fileName);
      } catch (blobError) {
        console.error('Both save methods failed:', blobError);
        throw new Error('Failed to save PDF. Please check browser download permissions and try again.');
      }
    }
  } catch (error) {
    console.error('Error generating PDF:', error);
    throw new Error(`Failed to generate PDF: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}
