import { Document, Packer, Paragraph, ImageRun, AlignmentType, WidthType } from 'docx';
import { saveAs } from 'file-saver';
import html2canvas from 'html2canvas-pro';
import { Story } from '../types';

interface CaptureElement {
  element: HTMLElement;
  type: 'cover' | 'spread' | 'backCover';
  pageIndex?: number;
}

export async function generateStoryWordFromTemplate(
  story: Story,
  captureElements: CaptureElement[]
): Promise<void> {
  try {
    console.log('Starting Word document generation from template...');
    console.log(`Capturing ${captureElements.length} elements`);

    if (captureElements.length === 0) {
      throw new Error('No elements provided to capture. Please ensure the book is fully loaded.');
    }

    const children: (Paragraph)[] = [];

    for (let i = 0; i < captureElements.length; i++) {
      const { element, type } = captureElements[i];
      
      console.log(`Capturing ${type} (${i + 1}/${captureElements.length})...`);

      // Validate element exists
      if (!element) {
        console.warn(`Element for ${type} is null, skipping...`);
        continue;
      }

      // Make element temporarily visible if hidden
      const originalDisplay = element.style.display;
      const originalVisibility = element.style.visibility;
      const originalOpacity = element.style.opacity;
      const originalPosition = element.style.position;
      
      element.style.display = 'block';
      element.style.visibility = 'visible';
      element.style.opacity = '1';
      element.style.position = 'relative';
      
      // Wait for styles to apply
      await new Promise(resolve => setTimeout(resolve, 200));

      try {
        // Capture the element as canvas
        const canvas = await html2canvas(element, {
          scale: 1.5,
          useCORS: true,
          logging: false,
          backgroundColor: '#ffffff',
          allowTaint: true,
          removeContainer: false,
          ignoreElements: (el) => {
            // Ignore navigation buttons and progress indicators
            return el.classList?.contains('z-50') || 
                   el.classList?.contains('z-40') ||
                   el.tagName === 'BUTTON';
          },
        });

        // Restore original styles
        element.style.display = originalDisplay;
        element.style.visibility = originalVisibility;
        element.style.opacity = originalOpacity;
        element.style.position = originalPosition;

        // Convert canvas to image data
        const imgData = canvas.toDataURL('image/png', 1.0);

        if (!imgData || imgData === 'data:,') {
          throw new Error(`Failed to convert ${type} to image data`);
        }

        // Convert data URL to ArrayBuffer
        const response = await fetch(imgData);
        const imgArrayBuffer = await response.arrayBuffer();

        // Calculate image dimensions for Word (maintain aspect ratio, fit to page width)
        const maxWidth = 600; // Points (8.33 inches at 72 DPI)
        const aspectRatio = canvas.height / canvas.width;
        const imgWidth = maxWidth;
        const imgHeight = maxWidth * aspectRatio;

        // Add page break before each element except the first
        if (i > 0) {
          children.push(new Paragraph({ text: '', pageBreakBefore: true }));
        }

        // Add the captured image to Word document
        children.push(
          new Paragraph({
            children: [
              new ImageRun({
                data: imgArrayBuffer,
                transformation: {
                  width: imgWidth,
                  height: imgHeight,
                },
                type: 'png',
              }),
            ],
            alignment: AlignmentType.CENTER,
            spacing: { after: 0 },
          })
        );
        
        console.log(`Added ${type} to Word document`);
      } catch (captureError) {
        console.error(`Error capturing ${type}:`, captureError);
        // Restore original styles even on error
        element.style.display = originalDisplay;
        element.style.visibility = originalVisibility;
        element.style.opacity = originalOpacity;
        element.style.position = originalPosition;
        throw new Error(`Failed to capture ${type}: ${captureError instanceof Error ? captureError.message : 'Unknown error'}`);
      }
    }

    // Create document with landscape orientation for spreads
    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: {
                orientation: 'landscape', // Landscape for two-page spreads
                width: 11906, // A4 landscape width in twips (11.69 inches)
                height: 8390, // A4 landscape height in twips (8.27 inches)
              },
              margin: {
                top: 1440, // 1 inch
                right: 1440,
                bottom: 1440,
                left: 1440,
              },
            },
          },
          children: children,
        },
      ],
    });

    // Generate and save
    const blob = await Packer.toBlob(doc);
    const fileName = `${story.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_storybook.docx`;
    saveAs(blob, fileName);
    
    console.log('Word document saved successfully:', fileName);
  } catch (error) {
    console.error('Error generating Word document from template:', error);
    throw new Error(`Failed to generate Word document: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

