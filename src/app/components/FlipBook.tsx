import React, { useState, useEffect, useRef } from 'react';
import { Story, BookTemplate } from '../types';
import { ChevronLeft, ChevronRight, RotateCw, Download } from 'lucide-react';
import { generateStoryPDFFromTemplate } from '../lib/pdfGeneratorFromTemplate';
import { captureElementToImage } from '../lib/captureElementToImage';
import { getTemplateStyles } from '../lib/bookTemplates';

// Helper function to combine two side images into a spread
async function combineSideImages(leftImageData: string, rightImageData: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const leftImg = new Image();
    const rightImg = new Image();
    
    let leftLoaded = false;
    let rightLoaded = false;
    
    const tryCombine = () => {
      if (!leftLoaded || !rightLoaded) return;
      
      // Create canvas for combined image
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Failed to get canvas context'));
        return;
      }
      
      // Set canvas dimensions (side by side)
      canvas.width = leftImg.width + rightImg.width;
      canvas.height = Math.max(leftImg.height, rightImg.height);
      
      // Draw left image
      ctx.drawImage(leftImg, 0, 0);
      
      // Draw right image
      ctx.drawImage(rightImg, leftImg.width, 0);
      
      // Convert to data URL
      const combinedData = canvas.toDataURL('image/png', 1.0);
      resolve(combinedData);
    };
    
    leftImg.onload = () => {
      leftLoaded = true;
      tryCombine();
    };
    leftImg.onerror = () => reject(new Error('Failed to load left image'));
    
    rightImg.onload = () => {
      rightLoaded = true;
      tryCombine();
    };
    rightImg.onerror = () => reject(new Error('Failed to load right image'));
    
    leftImg.src = leftImageData;
    rightImg.src = rightImageData;
  });
}

interface FlipBookProps {
  story: Story;
  onRestart: () => void;
  template: BookTemplate;
}

export const FlipBook: React.FC<FlipBookProps> = ({ story, onRestart, template }) => {
  // 0 = Cover
  // 1 = Spread 1 (Pages 0 & 1)
  // 2 = Spread 2 (Pages 2 & 3)
  // ...
  // Last = Back Cover
  const [viewIndex, setViewIndex] = useState(0);
  const [isFlipping, setIsFlipping] = useState(false);
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  
  // Get template-specific styles (use story.template if available, otherwise use prop)
  const activeTemplate = story.template || template || BookTemplate.CLASSIC;
  const styles = getTemplateStyles(activeTemplate);
  
  // Refs for capturing each view
  const coverRef = useRef<HTMLDivElement>(null);
  const spreadRefs = useRef<(HTMLDivElement | null)[]>([]);
  const backCoverRef = useRef<HTMLDivElement>(null);

  const handleDownloadPDF = async () => {
    setIsGeneratingPDF(true);
    try {
      console.log('Starting PDF generation from template...');
      
      const originalViewIndex = viewIndex;
      const capturedImages: Array<{ imageData: string; type: 'cover' | 'spread' | 'backCover'; pageIndex?: number }> = [];
      
      // Capture cover (viewIndex 0) - capture immediately while visible
      setViewIndex(0);
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      let coverElement: HTMLElement | null = null;
      for (let retry = 0; retry < 15; retry++) {
        coverElement = coverRef.current;
        if (coverElement && document.contains(coverElement)) {
          const rect = coverElement.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            break;
          }
        }
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      
      if (coverElement && document.contains(coverElement)) {
        // Temporarily remove overflow-hidden to ensure all content is captured
        const originalOverflow = coverElement.style.overflow;
        const originalOverflowY = coverElement.style.overflowY;
        const originalOverflowX = coverElement.style.overflowX;
        
        // Also check inner div
        const innerDiv = coverElement.querySelector('.border-4') as HTMLElement;
        let innerOverflow = '';
        let innerOverflowY = '';
        let innerOverflowX = '';
        
        if (innerDiv) {
          innerOverflow = innerDiv.style.overflow;
          innerOverflowY = innerDiv.style.overflowY;
          innerOverflowX = innerDiv.style.overflowX;
          innerDiv.style.overflow = 'visible';
          innerDiv.style.overflowY = 'visible';
          innerDiv.style.overflowX = 'visible';
        }
        
        coverElement.style.overflow = 'visible';
        coverElement.style.overflowY = 'visible';
        coverElement.style.overflowX = 'visible';
        
        await new Promise(resolve => setTimeout(resolve, 200));
        
        console.log('Capturing cover...');
        const imageData = await captureElementToImage(coverElement);
        capturedImages.push({ imageData, type: 'cover' });
        console.log('Cover captured successfully');
        
        // Restore original overflow styles
        coverElement.style.overflow = originalOverflow;
        coverElement.style.overflowY = originalOverflowY;
        coverElement.style.overflowX = originalOverflowX;
        
        if (innerDiv) {
          innerDiv.style.overflow = innerOverflow;
          innerDiv.style.overflowY = innerOverflowY;
          innerDiv.style.overflowX = innerOverflowX;
        }
      } else {
        throw new Error('Cover element not found or not in document after retries');
      }
      
      // Capture each spread - capture each side separately to ensure both are captured
      for (let i = 1; i < totalViews - 1; i++) {
        const pageIndex = i - 1;
        setViewIndex(i);
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        let spreadDiv: HTMLElement | null = null;
        for (let retry = 0; retry < 15; retry++) {
          spreadDiv = document.querySelector(`[data-spread-index="${pageIndex}"]`) as HTMLElement;
          if (spreadDiv && document.contains(spreadDiv)) {
            const rect = spreadDiv.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
              break;
            }
          }
          await new Promise(resolve => setTimeout(resolve, 300));
        }
        
        if (spreadDiv && document.contains(spreadDiv)) {
          // Find left and right sides separately
          let leftSide: HTMLElement | null = null;
          let rightSide: HTMLElement | null = null;
          
          for (let j = 0; j < spreadDiv.children.length; j++) {
            const child = spreadDiv.children[j] as HTMLElement;
            if (child.classList.contains('border-r')) {
              leftSide = child;
            } else if (child.classList.contains('border-l')) {
              rightSide = child;
            }
          }
          
          if (!leftSide || !rightSide) {
            throw new Error(`Could not find both sides of spread ${pageIndex}`);
          }
          
          // Preload background images for both sides
          const preloadPromises: Promise<void>[] = [];
          
          // Preload left side
          const leftBgImage = window.getComputedStyle(leftSide).backgroundImage;
          if (leftBgImage && leftBgImage !== 'none') {
            const urlMatch = leftBgImage.match(/url\(['"]?([^'"]+)['"]?\)/);
            if (urlMatch && urlMatch[1]) {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              preloadPromises.push(new Promise((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
                img.src = urlMatch[1];
              }));
            }
          }
          
          // Preload right side
          const rightBgImage = window.getComputedStyle(rightSide).backgroundImage;
          if (rightBgImage && rightBgImage !== 'none') {
            const urlMatch = rightBgImage.match(/url\(['"]?([^'"]+)['"]?\)/);
            if (urlMatch && urlMatch[1]) {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              preloadPromises.push(new Promise((resolve) => {
                img.onload = () => resolve();
                img.onerror = () => resolve();
                img.src = urlMatch[1];
              }));
            }
          }
          
          await Promise.all(preloadPromises);
          await new Promise(resolve => setTimeout(resolve, 800));
          
          // Capture each side separately and combine them
          // This ensures both sides are captured correctly
          console.log(`Capturing spread ${pageIndex} - left side...`);
          const leftImageData = await captureElementToImage(leftSide);
          
          console.log(`Capturing spread ${pageIndex} - right side...`);
          // For right side, temporarily convert background-image to img tag for better capture
          const page = story.pages[pageIndex];
          let tempImgElement: HTMLImageElement | null = null;
          const originalBgImage = rightSide.style.backgroundImage;
          
          if (page && page.imageUrl) {
            // Create img element to replace background-image
            tempImgElement = document.createElement('img');
            tempImgElement.src = page.imageUrl;
            tempImgElement.style.cssText = `
              position: absolute;
              top: 0;
              left: 0;
              width: 100%;
              height: 100%;
              object-fit: cover;
              z-index: 0;
              display: block;
            `;
            tempImgElement.crossOrigin = 'anonymous';
            
            // Wait for image to load
            await new Promise<void>((resolve) => {
              if (tempImgElement) {
                if (tempImgElement.complete && tempImgElement.naturalWidth > 0) {
                  resolve();
                } else {
                  tempImgElement.onload = () => resolve();
                  tempImgElement.onerror = () => resolve();
                  // Force load
                  if (!tempImgElement.src) {
                    tempImgElement.src = page.imageUrl!;
                  }
                }
              } else {
                resolve();
              }
            });
            
            // Remove background-image and add img element
            rightSide.style.backgroundImage = 'none';
            rightSide.insertBefore(tempImgElement, rightSide.firstChild);
            await new Promise(resolve => setTimeout(resolve, 500));
          }
          
          const rightImageData = await captureElementToImage(rightSide);
          
          // Restore right side
          if (tempImgElement && tempImgElement.parentElement === rightSide) {
            rightSide.removeChild(tempImgElement);
            rightSide.style.backgroundImage = originalBgImage || `url(${page?.imageUrl || ''})`;
          }
          
          // Combine left and right images into a single spread image
          console.log(`Combining left and right sides for spread ${pageIndex}...`);
          const combinedImageData = await combineSideImages(leftImageData, rightImageData);
          
          capturedImages.push({ imageData: combinedImageData, type: 'spread', pageIndex });
          console.log(`Spread ${pageIndex} captured and combined successfully`);
        } else {
          throw new Error(`Could not find spread ${pageIndex}. Please ensure all pages are loaded.`);
        }
      }
      
      // Capture back cover - capture immediately while visible
      setViewIndex(totalViews - 1);
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      let backCoverElement: HTMLElement | null = null;
      for (let retry = 0; retry < 15; retry++) {
        backCoverElement = backCoverRef.current;
        if (backCoverElement && document.contains(backCoverElement)) {
          const rect = backCoverElement.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            break;
          }
        }
        await new Promise(resolve => setTimeout(resolve, 300));
      }
      
      if (backCoverElement && document.contains(backCoverElement)) {
        console.log('Capturing back cover...');
        const imageData = await captureElementToImage(backCoverElement);
        capturedImages.push({ imageData, type: 'backCover' });
        console.log('Back cover captured successfully');
      } else {
        throw new Error('Back cover element not found or not in document after retries');
      }
      
      // Restore original view
      setViewIndex(originalViewIndex);
      await new Promise(resolve => setTimeout(resolve, 200));
      
      if (capturedImages.length === 0) {
        throw new Error('No images captured. Please ensure the book is fully loaded.');
      }
      
      console.log(`Captured ${capturedImages.length} images for PDF`);
      
      // Generate PDF from captured images
      await generateStoryPDFFromTemplate(story, capturedImages);
      console.log('PDF generation completed successfully');
    } catch (error) {
      console.error('Error generating PDF:', error);
      let errorMessage = 'Unknown error occurred';
      
      if (error instanceof Error) {
        errorMessage = error.message;
        // Remove duplicate "Failed to generate PDF:" prefix if present
        if (errorMessage.startsWith('Failed to generate PDF: ')) {
          errorMessage = errorMessage.replace('Failed to generate PDF: ', '');
        }
      }
      
      alert(`Failed to generate PDF: ${errorMessage}\n\nPlease check the browser console (F12) for more details.`);
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const totalContentPages = story.pages.length;
  // Each content page gets its own spread: Left = Content page, Right = Image-only page
  // Total views: Cover + Content Spreads (one per content page) + Back Cover
  const totalViews = 1 + totalContentPages + 1;

  const handleNext = () => {
    if (viewIndex < totalViews - 1 && !isFlipping) {
      setIsFlipping(true);
      setTimeout(() => {
        setViewIndex(prev => prev + 1);
        setIsFlipping(false);
      }, 300);
    }
  };

  const handlePrev = () => {
    if (viewIndex > 0 && !isFlipping) {
      setIsFlipping(true);
      setTimeout(() => {
        setViewIndex(prev => prev - 1);
        setIsFlipping(false);
      }, 300);
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewIndex, isFlipping]);

  // --- Render Helpers ---

  const bookOuterClass =
    'w-full max-w-5xl aspect-[3/2] shadow-2xl rounded-lg overflow-hidden relative';

  const Cover = () => {
    return (
      <div ref={coverRef} className={`${bookOuterClass} ${styles.cover.container}`}>
        {/* Generated Image - Full Size Cover */}
        {story.pages[0]?.imageUrl && (
          <img 
            src={story.pages[0].imageUrl} 
            alt="Story cover illustration" 
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}

        {/* Dark overlay for better text readability and depth */}
        <div className="absolute inset-0 bg-black/20 pointer-events-none z-0"></div>

        {/* Author text at bottom - single line */}
        <div className="absolute bottom-8 left-0 right-0 flex justify-center z-10">
          <p className={`${styles.cover.text} font-serif-story text-lg md:text-xl drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] whitespace-nowrap text-white`}>
            written by Maaz Mansoor
          </p>
        </div>
      </div>
    );
  };

  const BackCover = () => (
    <div ref={backCoverRef} className={`w-full max-w-md md:max-w-lg aspect-[2/3] flex flex-col items-center justify-center p-12 ${styles.backCover.container} border-[8px] md:border-[12px] rounded-l-lg rounded-r-sm shadow-2xl`}>
      <div className={`w-full h-full border-4 ${styles.backCover.inner} flex flex-col items-center justify-center p-8`}>
        <h2 className={`font-title text-4xl mb-6 ${styles.backCover.text}`}>The End</h2>
        <div className={`w-16 h-16 ${styles.cover.accent}/20 mb-8`}>
            <SparkleIcon />
        </div>
        <button 
            onClick={onRestart}
            className={`group relative px-8 py-3 ${styles.backCover.button} text-white rounded-full font-bold transition-all shadow-lg overflow-hidden`}
        >
            <span className="relative z-10 flex items-center gap-2">
                <RotateCw size={18} />
                Write Another Story
            </span>
        </button>
      </div>
    </div>
  );

  const PageContent = ({ pageIndex }: { pageIndex: number }) => {
    const page = story.pages[pageIndex];
    if (!page) return <div className={`w-full h-full ${styles.page.bg} paper-texture shadow-inner`}></div>;

    // Use image as background or fallback to light gradient
    const backgroundStyle = page.imageUrl 
      ? { backgroundImage: `url(${page.imageUrl})` }
      : {};

    return (
      <div 
        className={`w-full h-full flex flex-col p-6 md:p-8 lg:p-10 relative shadow-inner overflow-hidden`}
        style={{
          ...backgroundStyle,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundColor: page.imageUrl ? undefined : '#f5f1eb'
        }}
      >
        {/* Light overlay for better text readability */}
        <div className="absolute inset-0 bg-white/60 backdrop-blur-[1px] pointer-events-none z-0"></div>
        
        {/* Page Number */}
        <div className={`absolute bottom-4 left-1/2 transform -translate-x-1/2 text-white/80 font-bold text-xs md:text-sm tracking-widest drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] z-10`}>
          - {pageIndex + 1} -
        </div>

        <div className="flex-1 flex flex-col justify-center items-center overflow-y-auto scrollbar-hide relative z-10">
            {/* Loading indicator if image is being generated */}
            {page.isLoadingImage && !page.imageUrl && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-white bg-black/20 backdrop-blur-sm z-20">
                    <div className="w-10 h-10 border-4 border-white/30 border-t-white rounded-full animate-spin mb-3"></div>
                    <span className="text-sm font-bold uppercase tracking-wide opacity-90 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">Illustrating...</span>
                </div>
            )}

            {/* Text Container - Overlaid on image background */}
            <div className={`w-full font-fredoka text-base md:text-lg lg:text-xl leading-relaxed text-black text-center px-4 md:px-6 py-4 md:py-6 rounded-2xl bg-white/85 backdrop-blur-sm shadow-xl border-4 border-white/50 max-w-[90%]`}>
                <span className={`inline-block text-5xl md:text-6xl lg:text-7xl font-bold mr-2 leading-[0.9] text-purple-600 drop-shadow-[0_2px_4px_rgba(255,255,255,0.8)]`}>
                  {page.text.charAt(0)}
                </span>
                <span className="drop-shadow-[0_1px_2px_rgba(0,0,0,0.1)]">
                  {page.text.slice(1)}
                </span>
            </div>
        </div>
      </div>
    );
  };

  const ImageOnlyPage = ({ pageIndex }: { pageIndex: number }) => {
    const page = story.pages[pageIndex];
    if (!page) return <div className={`w-full h-full ${styles.page.bg} shadow-inner`}></div>;

    // Use background-image like PageContent does (which works perfectly in PDF)
    const backgroundStyle = page.imageUrl 
      ? { backgroundImage: `url(${page.imageUrl})` }
      : {};

    return (
      <div 
        className={`w-full h-full relative shadow-inner overflow-hidden`}
        style={{
          ...backgroundStyle,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundColor: page.imageUrl ? undefined : '#f5f1eb'
        }}
      >
        {/* Page Number - same as left side */}
        <div className={`absolute bottom-4 left-1/2 transform -translate-x-1/2 text-white/80 font-bold text-xs md:text-sm tracking-widest drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] z-10`}>
          - {pageIndex + 1} -
        </div>

        {/* Loading indicator if image is being generated */}
        {page.isLoadingImage && !page.imageUrl && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-white bg-black/20 backdrop-blur-sm z-20">
            <div className="w-10 h-10 border-4 border-white/30 border-t-white rounded-full animate-spin mb-3"></div>
            <span className="text-sm font-bold uppercase tracking-wide opacity-90 drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">Illustrating...</span>
          </div>
        )}
      </div>
    );
  };

  const Spread = ({ spreadIndex }: { spreadIndex: number }) => {
    // Each spread shows: Left = Content page, Right = Image-only of the same page
    // View 1 -> Left: Page 0 (content), Right: Page 0 (image-only)
    // View 2 -> Left: Page 1 (content), Right: Page 1 (image-only)
    const contentPageIndex = spreadIndex;

    return (
      <div 
        ref={(el) => {
          spreadRefs.current[spreadIndex] = el;
        }}
        data-spread-index={spreadIndex}
        className={`flex ${bookOuterClass} ${styles.spread.bg}`}
      >
        {/* Spine Shadow */}
        <div className="absolute left-1/2 top-0 bottom-0 w-12 -ml-6 bg-gradient-to-r from-transparent via-black/10 to-transparent z-20 pointer-events-none mix-blend-multiply"></div>

        {/* Left Page - Content with text and image background */}
        <div className={`w-1/2 h-full border-r ${styles.spread.border} relative`}>
           <PageContent pageIndex={contentPageIndex} />
        </div>

        {/* Right Page - Image only */}
        <div className={`w-1/2 h-full border-l ${styles.spread.border} relative`}>
           <ImageOnlyPage pageIndex={contentPageIndex} />
        </div>
      </div>
    );
  };

  // --- Main Render ---

  return (
    <div className="relative w-full h-full flex items-center justify-center p-4 md:p-12">
      {/* Previous Button */}
      <button 
        onClick={handlePrev}
        disabled={viewIndex === 0}
        className="absolute left-2 md:left-8 z-50 p-3 rounded-full bg-white/10 backdrop-blur-md text-white hover:bg-white/20 disabled:opacity-0 transition-all hover:scale-110"
      >
        <ChevronLeft size={32} />
      </button>

      {/* Book Content Area */}
      <div className={`w-full flex justify-center transition-all duration-500 ease-in-out transform ${isFlipping ? 'scale-95 opacity-80 blur-[1px]' : 'scale-100 opacity-100 blur-0'}`}>
        {viewIndex === 0 && <Cover />}
        {viewIndex > 0 && viewIndex < totalViews - 1 && <Spread spreadIndex={viewIndex - 1} />}
        {viewIndex === totalViews - 1 && <BackCover />}
      </div>

      {/* Next Button */}
      <button 
        onClick={handleNext}
        disabled={viewIndex === totalViews - 1}
        className="absolute right-2 md:right-8 z-50 p-3 rounded-full bg-white/10 backdrop-blur-md text-white hover:bg-white/20 disabled:opacity-0 transition-all hover:scale-110"
      >
        <ChevronRight size={32} />
      </button>
      
      {/* Download Button */}
      <div className="absolute top-4 right-4 z-50">
        <button
          onClick={handleDownloadPDF}
          disabled={isGeneratingPDF}
          className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium transition-all shadow-lg hover:shadow-amber-900/50 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          title="Download as PDF"
        >
          <Download size={18} className={isGeneratingPDF ? 'animate-spin' : ''} />
          {isGeneratingPDF ? 'Generating...' : 'Download PDF'}
        </button>
      </div>
      
      {/* Progress Indicator */}
      <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-2 z-40">
        {Array.from({ length: totalViews }).map((_, i) => (
            <div 
                key={i}
                className={`w-2 h-2 rounded-full transition-all duration-300 ${i === viewIndex ? 'bg-amber-500 w-6' : 'bg-stone-600'}`}
            />
        ))}
      </div>
    </div>
  );
};

const SparkleIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className="w-full h-full">
        <path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
);
