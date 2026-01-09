"use client";

import React, { useState, useRef } from "react";
import { Story, AppState, StoryPage, BookTemplate } from "./types";
import { FlipBook } from "./components/FlipBook";
import { Button } from "./components/Button";
import { BookOpen, Sparkles, PenTool, AlertCircle, Key, X, Upload } from "lucide-react";
import Link from "next/link";
import { track } from "@vercel/analytics";

export default function Home() {
  const [status, setStatus] = useState<AppState>(AppState.IDLE);
  const [prompt, setPrompt] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [isApiKeyModalOpen, setIsApiKeyModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [story, setStory] = useState<Story | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [userImage, setUserImage] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<BookTemplate>(BookTemplate.CLASSIC);

  // Ref to track if we should continue generating images
  const isGeneratingImagesRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        setError("Image size must be less than 10MB");
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        setUserImage(result);
        setImagePreview(result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRemoveImage = () => {
    setUserImage(null);
    setImagePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleGenerateStory = async () => {
    if (!prompt.trim()) return;

    track("generate_story");

    if (!apiKey.trim()) {
      setModalError(null);
      setIsApiKeyModalOpen(true);
      return;
    }

    setStatus(AppState.GENERATING_STORY);
    setError(null);
    setStory(null);
    isGeneratingImagesRef.current = false;

    try {
      const response = await fetch("/api/generate-story", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, apiKey, userImage }),
      });

      if (!response.ok) {
        throw new Error("Failed to generate story");
      }

      const generatedStory: Story = await response.json();
      // Add selected template to story
      generatedStory.template = selectedTemplate;
      setStory(generatedStory);
      setStatus(AppState.READING);

      // Start generating images in the background
      startImageGenerationQueue(generatedStory);
    } catch (err) {
      console.error(err);
      setError("Failed to weave your story. Please try a different prompt.");
      setStatus(AppState.ERROR);
    }
  };

  const startImageGenerationQueue = async (currentStory: Story) => {
    isGeneratingImagesRef.current = true;
    const pages = [...currentStory.pages];

    // We generate images sequentially to ensure order and manage rate limits gently
    for (let i = 0; i < pages.length; i++) {
      if (!isGeneratingImagesRef.current) {
        console.log(`Image generation stopped by user at page ${i}`);
        break;
      }

      // Update loading state for this page
      updatePageStatus(i, { isLoadingImage: true });
      console.log(`Starting image generation for page ${i + 1}/${pages.length}`);

      // Retry logic for image generation
      let imageUrl: string | null = null;
      const maxRetries = 2;
      let retryCount = 0;

      while (retryCount <= maxRetries && !imageUrl && isGeneratingImagesRef.current) {
        try {
          const response = await fetch("/api/generate-image", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ 
              prompt: pages[i].imagePrompt, 
              apiKey, 
              userImage: currentStory.userImage || null,
              visualTheme: currentStory.visualTheme || null
            }),
          });

          if (response.status === 429) {
            const data = await response.json();
            setModalError(
              data.message ||
                "Free tier quota exceeded. Please enter a paid Gemini API key."
            );
            setIsApiKeyModalOpen(true);
            isGeneratingImagesRef.current = false;
            updatePageStatus(i, { isLoadingImage: false });
            console.log(`Quota exceeded, stopping image generation at page ${i}`);
            break;
          }

          if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            console.error(`Failed to generate image for page ${i + 1}, attempt ${retryCount + 1}/${maxRetries + 1}:`, response.status, errorData);
            
            if (retryCount < maxRetries) {
              // Retry with exponential backoff
              const delay = 2000 * (retryCount + 1);
              console.log(`Retrying page ${i + 1} after ${delay}ms...`);
              await new Promise(resolve => setTimeout(resolve, delay));
              retryCount++;
              continue;
            } else {
              // Max retries reached, skip this page
              console.warn(`Max retries reached for page ${i + 1}, skipping...`);
              updatePageStatus(i, { isLoadingImage: false });
              break;
            }
          }

          const responseData = await response.json();
          imageUrl = responseData.imageUrl;

          if (!isGeneratingImagesRef.current) {
            console.log(`Image generation stopped by user after page ${i}`);
            break;
          }

          if (imageUrl) {
            updatePageStatus(i, { imageUrl, isLoadingImage: false });
            console.log(`Successfully generated image for page ${i + 1}${retryCount > 0 ? ` (after ${retryCount} retries)` : ''}`);
          } else {
            console.warn(`No image URL returned for page ${i + 1}`);
            if (retryCount < maxRetries) {
              retryCount++;
              await new Promise(resolve => setTimeout(resolve, 2000 * retryCount));
              continue;
            } else {
              updatePageStatus(i, { isLoadingImage: false });
            }
          }
        } catch (e) {
          console.error(`Error generating image for page ${i + 1}, attempt ${retryCount + 1}/${maxRetries + 1}:`, e);
          
          if (retryCount < maxRetries && isGeneratingImagesRef.current) {
            // Retry with exponential backoff
            const delay = 2000 * (retryCount + 1);
            console.log(`Retrying page ${i + 1} after ${delay}ms due to error...`);
            await new Promise(resolve => setTimeout(resolve, delay));
            retryCount++;
            continue;
          } else {
            // Max retries reached or generation stopped
            console.warn(`Max retries reached for page ${i + 1} or generation stopped, skipping...`);
            updatePageStatus(i, { isLoadingImage: false });
            break;
          }
        }
      }

      // Add a delay between requests to avoid rate limiting (except for last page)
      if (i < pages.length - 1 && isGeneratingImagesRef.current) {
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
    }
    isGeneratingImagesRef.current = false;
    console.log('Image generation queue completed');
  };

  const updatePageStatus = (index: number, updates: Partial<StoryPage>) => {
    setStory((prev) => {
      if (!prev) return null;
      const newPages = [...prev.pages];
      newPages[index] = { ...newPages[index], ...updates };
      return { ...prev, pages: newPages };
    });
  };

  const handleRestart = () => {
    isGeneratingImagesRef.current = false;
    setStatus(AppState.IDLE);
    setPrompt("");
    setStory(null);
    setUserImage(null);
    setImagePreview(null);
    setSelectedTemplate(BookTemplate.CLASSIC);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="min-h-screen bg-[#1a1a1a] text-stone-200 flex flex-col relative overflow-hidden font-sans">
      {/* Ambient Background */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-900/20 rounded-full blur-[120px]"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-amber-900/20 rounded-full blur-[120px]"></div>
      </div>

      {/* Header */}
      <header className="relative z-10 p-6 flex flex-col md:flex-row items-center justify-between max-w-7xl mx-auto w-full gap-4">
        <div className="flex items-center gap-3">
          <div className="bg-gradient-to-br from-amber-400 to-orange-600 p-2 rounded-lg shadow-lg shadow-orange-900/50">
            <BookOpen className="text-white h-6 w-6" />
          </div>
          <h1 className="font-sans text-2xl md:text-3xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-amber-200 to-orange-100">
            Storybook
          </h1>
        </div>

        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            onClick={() => {
              setModalError(null);
              setIsApiKeyModalOpen(true);
            }}
            className="text-stone-400 hover:text-amber-400"
          >
            <Key className="w-4 h-4 mr-2" />
            {apiKey ? "Update API Key" : "Add Gemini API Key"}
          </Button>

          {status === AppState.READING && (
            <Button
              variant="ghost"
              onClick={handleRestart}
              className="hidden md:flex"
            >
              Create New Story
            </Button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 relative z-10 flex flex-col items-center justify-center p-4 md:p-8 w-full max-w-7xl mx-auto">
        {status === AppState.IDLE && (
          <div className="w-full max-w-2xl flex flex-col items-center text-center animate-fade-in">
            <div className="mb-8 p-4 rounded-full bg-amber-500/10 border border-amber-500/20">
              <Sparkles className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="font-title text-4xl md:text-5xl mb-6 text-white drop-shadow-lg">
              What story shall we tell today?
            </h2>
            <p className="text-lg text-stone-400 mb-10 max-w-md leading-relaxed">
              Enter a short idea, character, or theme, and watch as we weave a
              magical illustrated book just for you.
            </p>

            {/* Book Template Selection */}
            <div className="w-full mb-6">
              <div className="bg-stone-800/50 backdrop-blur-xl border border-stone-700 rounded-2xl p-4 shadow-xl">
                <label className="block text-sm font-medium text-stone-400 mb-3">
                  Choose Book Template
                </label>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Classic Template */}
                  <button
                    onClick={() => setSelectedTemplate(BookTemplate.CLASSIC)}
                    className={`p-4 rounded-xl border-2 transition-all ${
                      selectedTemplate === BookTemplate.CLASSIC
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-stone-700 bg-stone-800/30 hover:border-amber-500/50'
                    }`}
                  >
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-16 h-20 bg-gradient-to-br from-amber-900/40 to-amber-700/40 rounded-lg border-2 border-amber-500/30 mb-2"></div>
                      <span className="text-sm font-medium text-stone-300">Classic</span>
                      <span className="text-xs text-stone-500">Vintage & Elegant</span>
                    </div>
                  </button>

                  {/* Modern Template */}
                  <button
                    onClick={() => setSelectedTemplate(BookTemplate.MODERN)}
                    className={`p-4 rounded-xl border-2 transition-all ${
                      selectedTemplate === BookTemplate.MODERN
                        ? 'border-blue-500 bg-blue-500/10'
                        : 'border-stone-700 bg-stone-800/30 hover:border-blue-500/50'
                    }`}
                  >
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-16 h-20 bg-gradient-to-br from-blue-900/40 to-blue-700/40 rounded-lg border-2 border-blue-500/30 mb-2"></div>
                      <span className="text-sm font-medium text-stone-300">Modern</span>
                      <span className="text-xs text-stone-500">Clean & Minimal</span>
                    </div>
                  </button>

                  {/* Whimsical Template */}
                  <button
                    onClick={() => setSelectedTemplate(BookTemplate.WHIMSICAL)}
                    className={`p-4 rounded-xl border-2 transition-all ${
                      selectedTemplate === BookTemplate.WHIMSICAL
                        ? 'border-purple-500 bg-purple-500/10'
                        : 'border-stone-700 bg-stone-800/30 hover:border-purple-500/50'
                    }`}
                  >
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-16 h-20 bg-gradient-to-br from-purple-900/40 to-pink-700/40 rounded-lg border-2 border-purple-500/30 mb-2"></div>
                      <span className="text-sm font-medium text-stone-300">Whimsical</span>
                      <span className="text-xs text-stone-500">Colorful & Playful</span>
                    </div>
                  </button>
                </div>
              </div>
            </div>

            {/* Image Upload Section */}
            <div className="w-full mb-6">
              <div className="bg-stone-800/50 backdrop-blur-xl border border-stone-700 rounded-2xl p-4 shadow-xl">
                <label className="block text-sm font-medium text-stone-400 mb-3">
                  Upload an Image (Optional - for style reference)
                </label>
                {!imagePreview ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-stone-600 rounded-xl p-8 text-center cursor-pointer hover:border-amber-500/50 transition-all hover:bg-stone-800/30"
                  >
                    <Upload className="w-8 h-8 text-stone-500 mx-auto mb-3" />
                    <p className="text-stone-400 text-sm mb-1">
                      Click to upload or drag and drop
                    </p>
                    <p className="text-stone-600 text-xs">
                      PNG, JPG up to 10MB
                    </p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </div>
                ) : (
                  <div className="relative">
                    <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-stone-700 animated-image-scene">
                      <img
                        src={imagePreview}
                        alt="Preview"
                        className="w-full h-full object-cover animate-gentle-sway"
                      />
                      {/* Animated sparkle effects */}
                      <div className="sparkle-overlay">
                        <div className="sparkle"></div>
                        <div className="sparkle"></div>
                        <div className="sparkle"></div>
                        <div className="sparkle"></div>
                      </div>
                    </div>
                    <button
                      onClick={handleRemoveImage}
                      className="absolute top-2 right-2 p-2 bg-black/60 hover:bg-black/80 rounded-full text-white transition-all"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="w-full bg-stone-800/50 backdrop-blur-xl border border-stone-700 rounded-2xl p-2 shadow-2xl shadow-black/50 transition-all focus-within:border-amber-500/50 focus-within:ring-4 focus-within:ring-amber-500/10">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Example: A lonely robot who finds a flower on Mars..."
                className="w-full bg-transparent border-none text-xl text-white placeholder-stone-600 p-4 focus:ring-0 resize-none min-h-[120px] rounded-xl outline-none"
                maxLength={300}
              />
              <div className="flex justify-between items-center px-4 pb-2 pt-2">
                <span className="text-xs text-stone-600 font-medium">
                  {prompt.length}/300
                </span>
                <Button
                  onClick={handleGenerateStory}
                  disabled={!prompt.trim()}
                  className="shadow-amber-500/20"
                >
                  <PenTool className="w-4 h-4" />
                  Weave Story
                </Button>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap justify-center gap-3">
              {[
                "A magical cat who can control time",
                "A young astronaut exploring a candy planet",
                "A dragon who is afraid of fire",
              ].map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => setPrompt(suggestion)}
                  className="px-4 py-2 rounded-full bg-stone-800/50 border border-stone-700 text-stone-400 text-sm hover:bg-amber-500/10 hover:border-amber-500/50 hover:text-amber-200 transition-all"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}

        {status === AppState.GENERATING_STORY && (
          <div className="flex flex-col items-center justify-center animate-pulse">
            <div className="relative w-24 h-24 mb-8">
              <div className="absolute inset-0 border-4 border-amber-500/30 rounded-full animate-ping"></div>
              <div className="absolute inset-0 border-4 border-t-amber-500 rounded-full animate-spin"></div>
              <BookOpen className="absolute inset-0 m-auto text-amber-500 w-8 h-8" />
            </div>
            <h3 className="font-title text-2xl text-amber-100 mb-2">
              Weaving your tale...
            </h3>
            <p className="text-stone-400">
              Crafting characters and plot twists
            </p>
          </div>
        )}

        {status === AppState.ERROR && (
          <div className="flex flex-col items-center text-center max-w-md p-8 bg-red-900/20 border border-red-500/30 rounded-2xl">
            <AlertCircle className="w-12 h-12 text-red-400 mb-4" />
            <h3 className="font-title text-xl text-red-200 mb-2">
              The ink spilled!
            </h3>
            <p className="text-stone-400 mb-6">{error}</p>
            <Button
              variant="secondary"
              onClick={() => setStatus(AppState.IDLE)}
            >
              Try Again
            </Button>
          </div>
        )}

        {status === AppState.READING && story && (
          <div className="w-full h-full flex items-center justify-center perspective-1000">
            <FlipBook story={story} onRestart={handleRestart} template={selectedTemplate} />
          </div>
        )}
      </main>

      <footer className="relative z-10 p-4 text-center text-stone-600 text-sm">
        Powered by{" "}
        <Link href={"https://buildfastwithai.com"} target="_blank">
          Build Fast with AI
        </Link>
      </footer>

      {/* API Key Modal */}
      {isApiKeyModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-[#1a1a1a] border border-stone-700 rounded-2xl p-6 w-full max-w-md shadow-2xl relative">
            <button
              onClick={() => setIsApiKeyModalOpen(false)}
              className="absolute top-4 right-4 text-stone-500 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 mb-6">
              <div className="p-3 bg-amber-500/10 rounded-full">
                <Key className="w-6 h-6 text-amber-500" />
              </div>
              <h3 className="text-xl font-bold text-white">
                Enter Gemini API Key
              </h3>
            </div>

            {modalError && (
              <div className="mb-4 p-3 bg-red-900/20 border border-red-500/30 rounded-lg flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <p className="text-sm text-red-200">{modalError}</p>
              </div>
            )}

            <p className="text-stone-400 mb-6 text-sm leading-relaxed">
              To generate stories and images, you&apos;ll need a Google Gemini
              API key. Your key is used only for this session and is never
              stored on our servers.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-stone-500 mb-1.5 uppercase tracking-wider">
                  API Key
                </label>
                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full bg-black/20 border border-stone-700 text-white rounded-xl p-3 focus:ring-2 focus:ring-amber-500/50 focus:border-amber-500 outline-none transition-all placeholder-stone-700"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <Button
                  variant="ghost"
                  onClick={() => setIsApiKeyModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button onClick={() => setIsApiKeyModalOpen(false)}>
                  Save Key
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
