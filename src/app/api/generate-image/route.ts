import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const { prompt, apiKey: userApiKey, userImage, visualTheme } = await request.json();

    if (!prompt) {
      return NextResponse.json(
        { error: "Prompt is required" },
        { status: 400 }
      );
    }

    // Use user provided key, or fall back to env vars
    const apiKey = userApiKey;

    if (!apiKey) {
      return NextResponse.json(
        { error: "API key is required" },
        { status: 500 }
      );
    }

    const ai = new GoogleGenAI({
      apiKey: apiKey,
    });

    const config = {
      responseModalities: [
        'IMAGE',
      ],
      imageConfig: {
        imageSize: '1K',
      },
    };
    
    const model = 'gemini-3-pro-image-preview';
    
    // Build enhanced prompt with style reference
    let enhancedPrompt = prompt;
    if (visualTheme) {
      enhancedPrompt = `${prompt}\n\nStyle reference: ${visualTheme}`;
    }
    
    // Prepare contents with optional user image
    const parts: any[] = [];
    
    // If user provided an image, include it as a style reference
    if (userImage) {
      const base64Data = userImage.includes(',') 
        ? userImage.split(',')[1] 
        : userImage;
      
      const mimeType = userImage.startsWith('data:image/png') 
        ? 'image/png' 
        : userImage.startsWith('data:image/jpeg') || userImage.startsWith('data:image/jpg')
        ? 'image/jpeg'
        : 'image/png';

      parts.push({
        inlineData: {
          data: base64Data,
          mimeType: mimeType,
        },
      });
      
      enhancedPrompt = `CRITICAL FACE TRANSFER INSTRUCTIONS:
The provided reference image contains a real person's face. You MUST transfer/inherit this face into a cartoon/illustration style while preserving ALL facial features.

Generate an image that:
1. TRANSFERS the face from the reference image into cartoon/illustration style (like avatar generation)
2. Preserves the EXACT facial features: eye shape, nose shape, mouth shape, face shape, hair style and color, skin tone
3. Converts the realistic face into a cartoon/illustrated character while maintaining facial identity
4. Keeps the same facial proportions and distinctive features (e.g., if they have round eyes, keep round eyes; if they have curly hair, keep curly hair)
5. Matches the art style and color palette from the reference image
6. Incorporates this cartoonized character into the scene described in the prompt
7. The character should look like a cartoon version of the person in the reference image

Think of this as creating an avatar or cartoon version of the person - the face should be recognizable as the same person, just in cartoon/illustration style.

${enhancedPrompt}`;
    }
    
    parts.push({
      text: enhancedPrompt,
    });
    
    const contents = [
      {
        role: 'user',
        parts: parts,
      },
    ];

    // Using generateContentStream to capture the image
    const response = await ai.models.generateContentStream({
      model,
      config,
      contents,
    });

    let base64Image: string | null = null;

    try {
      for await (const chunk of response) {
        // Check for image data in candidates
        if (chunk.candidates?.[0]?.content?.parts) {
          for (const part of chunk.candidates[0].content.parts) {
            if (part.inlineData) {
              const inlineData = part.inlineData;
              // Construct data URL
              base64Image = `data:${inlineData.mimeType};base64,${inlineData.data}`;
              console.log('Image data received, size:', inlineData.data?.length || 0);
              // Continue to process all chunks to ensure stream is fully consumed
            }
          }
        }
      }
    } catch (streamError: any) {
      console.error('Error processing stream:', streamError);
      throw new Error(`Error processing response stream: ${streamError.message || 'Unknown error'}`);
    }

    if (!base64Image) {
      throw new Error("No image generated - the API did not return image data");
    }

    console.log('Successfully generated image');
    return NextResponse.json({ imageUrl: base64Image });

  } catch (error: any) {
    console.error("Error generating image:", error);
    
    const isQuotaExceeded = error.status === 429 || 
                           error.code === 429 || 
                           error.message?.includes('429') || 
                           error.message?.includes('quota');

    if (isQuotaExceeded) {
      return NextResponse.json(
        { error: "QUOTA_EXCEEDED", message: "Free tier quota exceeded. Please use a paid API key." },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { error: "Failed to generate image" },
      { status: 500 }
    );
  }
}
