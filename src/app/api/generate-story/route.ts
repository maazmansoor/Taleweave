import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateObject } from "ai";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";

// Define the schema for character descriptions
const CharacterSchema = z.object({
  name: z.string(),
  description: z.string(),
  appearance: z.string(),
});

// Define the schema for a story page
const StoryPageSchema = z.object({
  pageNumber: z.number(),
  title: z.string(),
  content: z.string(),
  characters: z.array(z.string()),
  setting: z.string(),
  mood: z.string(),
  imagePrompt: z.string().describe("A detailed visual description of the scene for an AI image generator. Include art style details like 'storybook illustration', 'watercolor', or 'vibrant digital art'."),
});


export async function POST(request: NextRequest) {
  try {
    const { prompt, apiKey, userImage } = await request.json();

    const google = createGoogleGenerativeAI({
      apiKey: apiKey,
    });

    if (!prompt) {
      return NextResponse.json(
        { error: "Prompt is required" },
        { status: 400 }
      );
    }

    const systemInstruction = `You are a master storyteller and children's book author. 
    Your goal is to write a captivating short story based on the user's input.
    The story must be exactly 5 pages long. Do not generate more or less than 5 pages.
    Each page should have 2-4 sentences of engaging narrative text.
    
    CRITICAL FOR IMAGE GENERATION:
    1. Define a consistent "visualTheme" for the entire book (e.g., "Watercolor style, soft pastel colors, whimsical atmosphere").
    2. For each character, provide a detailed "appearance" description that MUST be used in every image prompt where they appear.
    3. For each page, provide an "imagePrompt" that describes the scene action.
    4. ${userImage ? 'IMPORTANT: The user has provided a reference image with a character. This character MUST be the main character of the story. Describe this character\'s appearance in detail based on the reference image, and ensure this character appears in every page of the story.' : ''}
    
    The tone should be magical, whimsical, and appropriate for all ages.`;

    // If user provided an image, analyze it first to extract visual theme
    let imageAnalysisPrompt = "";
    let imageData: { data: string; mimeType: string } | null = null;
    
    if (userImage) {
      // Extract base64 data from data URL if needed
      const base64Data = userImage.includes(',') 
        ? userImage.split(',')[1] 
        : userImage;
      
      // Determine MIME type
      const mimeType = userImage.startsWith('data:image/png') 
        ? 'image/png' 
        : userImage.startsWith('data:image/jpeg') || userImage.startsWith('data:image/jpg')
        ? 'image/jpeg'
        : 'image/png';

      imageData = { data: base64Data, mimeType };

      imageAnalysisPrompt = `\n\nCRITICAL FACE ANALYSIS: The user has provided a reference image with a REAL PERSON'S FACE. Analyze this image in detail and extract:

1. FACIAL FEATURES (MUST be preserved in cartoon form):
   - Eye shape, size, and color
   - Nose shape and size
   - Mouth shape and lip features
   - Face shape (round, oval, square, etc.)
   - Hair style, color, and texture
   - Skin tone
   - Any distinctive facial features (freckles, dimples, etc.)
   - Facial proportions

2. The art style (e.g., watercolor, digital art, sketch, realistic, cartoon, etc.)

3. The color palette and mood

4. The visual atmosphere and lighting

5. Any distinctive artistic features

CRITICAL INSTRUCTIONS:
- The person from the reference image MUST be the main character of the story
- All story pages should feature this character
- The character's appearance description MUST include detailed facial features so they can be transferred into cartoon style
- The generated images should create a CARTOON/ILLUSTRATION version of this person's face (like avatar generation)
- The face should be recognizable as the same person, just in cartoon/illustration style
- Use these visual characteristics to create a "visualTheme" that matches the style of the provided image
- The generated story images should follow the same artistic style, color scheme, and mood as the reference image
- The character from the reference image MUST appear in every scene with their face transferred into cartoon style`;
    }

    const textPrompt = `Create a captivating and creative children's storybook based on this prompt: "${prompt}".${imageAnalysisPrompt}`;

    // Build the prompt with optional image
    let promptConfig: any;
    if (imageData) {
      // Use data URL format for the image
      const dataUrl = `data:${imageData.mimeType};base64,${imageData.data}`;
      promptConfig = {
        messages: [
          {
            role: 'user' as const,
            content: [
              {
                type: 'image' as const,
                image: dataUrl,
              },
              {
                type: 'text' as const,
                text: textPrompt,
              }
            ]
          }
        ]
      };
    } else {
      promptConfig = {
        prompt: textPrompt,
      };
    }

    const storySchema = z.object({
      title: z.string(),
      visualTheme: z.string().describe("A detailed description of the overall art style and visual atmosphere for the entire book. If a user image was provided, match its style closely."),
      pages: z.array(StoryPageSchema),
      characters: z.array(CharacterSchema),
      genre: z.string(),
      targetAge: z.string(),
    });

    const storyResult = await generateObject({
      model: google("gemini-2.5-flash"), 
      schema: storySchema,
      system: systemInstruction,
      ...promptConfig,
    });

    const story = storyResult.object as z.infer<typeof storySchema>;

    // Map to internal structure expected by frontend
    const mappedStory = {
      title: story.title,
      userImage: userImage || null,
      visualTheme: story.visualTheme || null,
      pages: story.pages.map(p => {
        // Construct a robust image prompt
        const charactersInScene = story.characters.filter(c => p.characters.includes(c.name));
        const characterDescriptions = charactersInScene.map(c => `${c.name} (${c.appearance})`).join(", ");
        
        // If user provided an image, emphasize face transfer to cartoon style
        const faceTransferNote = userImage 
          ? `CRITICAL FACE TRANSFER: Transfer the face from the user's reference image into cartoon/illustration style. The character must have the same facial features (eye shape, nose, mouth, face shape, hair, skin tone) as the reference image, but in cartoon/illustration style - like creating an avatar. The face should be recognizable as the same person, just cartoonized. `
          : '';
        
        const robustImagePrompt = `
          ${faceTransferNote}Style: ${story.visualTheme}.
          Scene: ${p.imagePrompt}.
          Characters present: ${characterDescriptions}.
          Cartoon/illustration style, no text, no words, high quality storybook illustration.
        `.trim().replace(/\s+/g, ' ');

        return {
          text: p.content,
          imagePrompt: robustImagePrompt,
          isLoadingImage: false
        };
      })
    };

    return NextResponse.json(mappedStory);

  } catch (error) {
    console.error("Error generating story:", error);
    return NextResponse.json(
      { error: "Failed to generate story" },
      { status: 500 }
    );
  }
}
