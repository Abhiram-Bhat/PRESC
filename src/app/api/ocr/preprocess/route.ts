import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const file = formData.get('image') as File
    
    if (!file) {
      return NextResponse.json(
        { error: 'No image file provided' },
        { status: 400 }
      )
    }

    // Convert file to buffer
    const buffer = Buffer.from(await file.arrayBuffer())
    
    // Process the image with Sharp
    const processedImageBuffer = await sharp(buffer)
      .resize({ 
        width: 2000, // Max width for better OCR
        height: 2000, // Max height
        fit: 'inside',
        withoutEnlargement: true
      })
      .sharpen({
        sigma: 1,
        flat: 1,
        jagged: 2
      })
      .normalize() // Enhance contrast
      .removeAlpha() // Remove alpha channel for OCR
      .png() // Convert to PNG for better quality
      .toBuffer()

    // Convert to base64 for response
    const base64Image = processedImageBuffer.toString('base64')
    const dataUrl = `data:image/png;base64,${base64Image}`

    return NextResponse.json({
      success: true,
      processedImage: dataUrl,
      originalSize: buffer.length,
      processedSize: processedImageBuffer.length,
      dimensions: await sharp(processedImageBuffer).metadata()
    })

  } catch (error) {
    console.error('Image preprocessing error:', error)
    return NextResponse.json(
      { error: 'Failed to preprocess image' },
      { status: 500 }
    )
  }
}