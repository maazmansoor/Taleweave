export interface StoryPage {
  text: string;
  imagePrompt: string;
  imageUrl?: string; // Populated after image generation
  isLoadingImage?: boolean;
}

export enum BookTemplate {
  CLASSIC = 'CLASSIC', // Current amber/brown vintage style
  MODERN = 'MODERN', // Clean, modern style
  WHIMSICAL = 'WHIMSICAL', // Colorful, playful style
}

export interface Story {
  title: string;
  pages: StoryPage[];
  userImage?: string | null;
  visualTheme?: string | null;
  template?: BookTemplate;
}

export enum AppState {
  IDLE = 'IDLE',
  GENERATING_STORY = 'GENERATING_STORY',
  READING = 'READING',
  ERROR = 'ERROR'
}

// Gemini Schema Types
export interface GeminiStorySchema {
  title: string;
  pages: {
    text: string;
    imagePrompt: string;
  }[];
}
