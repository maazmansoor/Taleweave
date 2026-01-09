import html2canvas from 'html2canvas-pro';

export async function captureElementToImage(element: HTMLElement): Promise<string> {
  // Scroll element into view to ensure it's rendered
  element.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'center' });
  await new Promise(resolve => setTimeout(resolve, 300));

  // Make element temporarily visible and ensure it's in the DOM
  const originalDisplay = element.style.display;
  const originalVisibility = element.style.visibility;
  const originalOpacity = element.style.opacity;
  const originalPosition = element.style.position;
  const originalTransform = element.style.transform;
  const originalZIndex = element.style.zIndex;
  const originalOverflow = element.style.overflow;
  const originalOverflowY = element.style.overflowY;
  const originalOverflowX = element.style.overflowX;
  
  // Ensure element is visible and properly positioned
  element.style.display = 'block';
  element.style.visibility = 'visible';
  element.style.opacity = '1';
  element.style.position = 'relative';
  element.style.transform = 'none';
  element.style.zIndex = '9999';
  // Temporarily set overflow to visible to capture all content (especially for cover)
  element.style.overflow = 'visible';
  element.style.overflowY = 'visible';
  element.style.overflowX = 'visible';
  
  // Also handle overflow on child elements that might clip content
  const childElements = element.querySelectorAll('*');
  const childOverflows: Array<{ el: HTMLElement; overflow: string; overflowY: string; overflowX: string }> = [];
  childElements.forEach((el) => {
    const htmlEl = el as HTMLElement;
    const computedOverflow = window.getComputedStyle(htmlEl).overflow;
    if (computedOverflow === 'hidden' || computedOverflow === 'clip') {
      childOverflows.push({
        el: htmlEl,
        overflow: htmlEl.style.overflow,
        overflowY: htmlEl.style.overflowY,
        overflowX: htmlEl.style.overflowX
      });
      htmlEl.style.overflow = 'visible';
      htmlEl.style.overflowY = 'visible';
      htmlEl.style.overflowX = 'visible';
    }
  });
  
  // Force a reflow to ensure styles are applied
  void element.offsetHeight;
  
  // Wait for styles to apply
  await new Promise(resolve => setTimeout(resolve, 500));
  
  // Preload images in the element - critical for PDF generation
  const images = element.querySelectorAll('img');
  console.log(`Found ${images.length} img elements to preload`);
  
  // Also preload CSS background images
  const elementsWithBackgrounds = element.querySelectorAll('*');
  const backgroundImagePromises: Promise<void>[] = [];
  
  elementsWithBackgrounds.forEach((el) => {
    const htmlEl = el as HTMLElement;
    const bgImage = window.getComputedStyle(htmlEl).backgroundImage;
    if (bgImage && bgImage !== 'none' && bgImage.startsWith('url(')) {
      // Extract URL from CSS background-image
      const urlMatch = bgImage.match(/url\(['"]?([^'"]+)['"]?\)/);
      if (urlMatch && urlMatch[1]) {
        const imageUrl = urlMatch[1];
        console.log('Found background image:', imageUrl.substring(0, 50));
        
        // Preload background image
        const bgImgPromise = new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            console.log('Background image preloaded');
            resolve();
          };
          img.onerror = () => {
            console.warn('Background image failed to preload');
            resolve(); // Continue even if it fails
          };
          img.src = imageUrl;
        });
        backgroundImagePromises.push(bgImgPromise);
      }
    }
  });
  
  console.log(`Found ${backgroundImagePromises.length} background images to preload`);
  
  const imagePromises = Array.from(images).map((img: HTMLImageElement, index) => {
    // For data URLs, they should load immediately, but we still need to wait for decode
    const isDataUrl = img.src.startsWith('data:');
    
    // Check if image is already loaded and has dimensions
    if (img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      console.log(`Image ${index} already loaded: ${img.naturalWidth}x${img.naturalHeight}`);
      // Even if complete, wait a bit for rendering
      return new Promise<void>(resolve => setTimeout(resolve, 200));
    }
    
    console.log(`Preloading image ${index}, src type: ${isDataUrl ? 'data URL' : 'URL'}`);
    
    return new Promise<void>((resolve) => {
      const timeout = setTimeout(() => {
        console.warn(`Image ${index} preload timeout after 8s`);
        resolve(); // Timeout after 8s
      }, 8000);
      
      // Handle successful load
      const handleLoad = () => {
        clearTimeout(timeout);
        console.log(`Image ${index} loaded successfully: ${img.naturalWidth}x${img.naturalHeight}`);
        // Wait a bit more to ensure rendering is complete
        setTimeout(() => resolve(), 300);
      };
      
      // Handle error
      const handleError = () => {
        clearTimeout(timeout);
        console.error(`Image ${index} failed to load:`, img.src.substring(0, 50));
        resolve(); // Continue even if image fails
      };
      
      // Set up event listeners
      img.addEventListener('load', handleLoad, { once: true });
      img.addEventListener('error', handleError, { once: true });
      
      // For data URLs, trigger load by setting src again if needed
      if (isDataUrl && !img.complete) {
        // Data URLs should load immediately, but force a reload to ensure decode
        const currentSrc = img.src;
        img.src = '';
        // Use requestAnimationFrame to ensure DOM update
        requestAnimationFrame(() => {
          img.src = currentSrc;
        });
      } else if (img.src && !img.complete) {
        // For regular URLs, preload in a new Image object
        const newImg = new Image();
        newImg.crossOrigin = 'anonymous';
        newImg.onload = () => {
          console.log(`Preloaded image ${index} via new Image()`);
        };
        newImg.onerror = () => {
          console.warn(`Failed to preload image ${index} via new Image()`);
        };
        newImg.src = img.src;
      } else if (img.complete) {
        // Image is marked as complete, but might not have dimensions yet
        // Wait a bit and check again
        setTimeout(() => {
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            handleLoad();
          } else {
            handleError();
          }
        }, 500);
      }
    });
  });
  
  // Wait for both img elements and background images to load
  await Promise.all([...imagePromises, ...backgroundImagePromises]);
  // Additional wait to ensure all images are fully rendered
  await new Promise(resolve => setTimeout(resolve, 500));
  
  // Verify all images are loaded
  const unloadedImages = Array.from(images).filter((img: HTMLImageElement) => 
    !img.complete || img.naturalWidth === 0 || img.naturalHeight === 0
  );
  if (unloadedImages.length > 0) {
    console.warn(`${unloadedImages.length} images may not be fully loaded:`, 
      unloadedImages.map((img: HTMLImageElement) => ({
        src: img.src.substring(0, 50),
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight
      }))
    );
  }

  // Verify element is still in the document
  if (!document.contains(element)) {
    throw new Error('Element is not in the document');
  }

  // Double-check element is still valid
  if (!element || !element.parentElement) {
    throw new Error('Element is no longer valid');
  }
  
  // Verify images are actually visible and have dimensions
  const allImages = element.querySelectorAll('img');
  const problematicImages: string[] = [];
  allImages.forEach((img: HTMLImageElement, index) => {
    const rect = img.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      problematicImages.push(`Image ${index}: dimensions are 0x0`);
    }
    if (img.naturalWidth === 0 || img.naturalHeight === 0) {
      problematicImages.push(`Image ${index}: natural dimensions are 0x0`);
    }
    if (window.getComputedStyle(img).display === 'none') {
      problematicImages.push(`Image ${index}: display is none`);
    }
    if (window.getComputedStyle(img).visibility === 'hidden') {
      problematicImages.push(`Image ${index}: visibility is hidden`);
    }
    if (window.getComputedStyle(img).opacity === '0') {
      problematicImages.push(`Image ${index}: opacity is 0`);
    }
  });
  
  // Also check for background images in child elements
  const allElementsWithBackgrounds = element.querySelectorAll('*');
  const backgroundImageInfo: string[] = [];
  allElementsWithBackgrounds.forEach((el) => {
    const htmlEl = el as HTMLElement;
    const bgImage = window.getComputedStyle(htmlEl).backgroundImage;
    if (bgImage && bgImage !== 'none') {
      const rect = htmlEl.getBoundingClientRect();
      backgroundImageInfo.push(`${htmlEl.className || htmlEl.tagName}: ${rect.width}x${rect.height}, bg: ${bgImage.substring(0, 50)}`);
    }
  });
  
  console.log(`Found ${backgroundImageInfo.length} elements with background images:`, backgroundImageInfo);
  
  if (problematicImages.length > 0) {
    console.warn('Potential image visibility issues:', problematicImages);
  } else if (allImages.length > 0) {
    console.log(`All ${allImages.length} img elements appear to be visible and have dimensions`);
  }

  // Capture the element as canvas
  // Note: html2canvas has issues with CSS lab() color function
  // Using foreignObjectRendering: false to avoid CSS parsing issues
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    allowTaint: true,
    foreignObjectRendering: false, // This avoids SVG foreignObject which has CSS parsing issues
    removeContainer: true,
    imageTimeout: 15000,
    ignoreElements: (el) => {
      const htmlEl = el as HTMLElement;
      return htmlEl.classList?.contains('z-50') || 
             htmlEl.classList?.contains('z-40') ||
             el.tagName === 'BUTTON' ||
             htmlEl.style.position === 'fixed';
    },
  }).catch((html2canvasError: any) => {
    console.error('html2canvas error:', html2canvasError);
    // Check if it's the lab() color error
    if (html2canvasError.message?.includes('lab') || html2canvasError.message?.includes('color') || html2canvasError.message?.includes('Attempting to parse')) {
      // If foreignObjectRendering: false didn't help, the CSS might be in stylesheets
      // Try one more time with a workaround - convert the element to an image first using a different method
      throw new Error('CSS color parsing error: html2canvas does not support modern CSS color functions like lab(). This is a limitation of html2canvas. Please try using a different browser or updating html2canvas to a newer version.');
    }
    throw new Error(`Failed to capture element: ${html2canvasError.message || 'Unknown error'}`);
  });

  // Restore original styles
  element.style.display = originalDisplay;
  element.style.visibility = originalVisibility;
  element.style.opacity = originalOpacity;
  element.style.position = originalPosition;
  element.style.transform = originalTransform;
  element.style.zIndex = originalZIndex;
  element.style.overflow = originalOverflow;
  element.style.overflowY = originalOverflowY;
  element.style.overflowX = originalOverflowX;
  
  // Restore child element overflow styles
  childOverflows.forEach(({ el, overflow, overflowY, overflowX }) => {
    el.style.overflow = overflow;
    el.style.overflowY = overflowY;
    el.style.overflowX = overflowX;
  });

  // Convert canvas to image data
  const imgData = canvas.toDataURL('image/png', 1.0);

  if (!imgData || imgData === 'data:,') {
    throw new Error('Failed to convert element to image data');
  }

  return imgData;
}

