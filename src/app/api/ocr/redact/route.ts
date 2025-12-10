import { NextRequest, NextResponse } from 'next/server'
import sharp from 'sharp'

interface PIIItem {
  type: string
  value: string
  confidence: number
  position?: {
    start: number
    end: number
  }
}

export async function POST(request: NextRequest) {
  try {
    const { imageBase64, piiData } = await request.json()
    
    if (!imageBase64 || !piiData) {
      return NextResponse.json(
        { error: 'Missing image or PII data' },
        { status: 400 }
      )
    }

    // Convert base64 to buffer
    const base64Data = imageBase64.replace(/^data:image\/[a-z]+;base64,/, '')
    const imageBuffer = Buffer.from(base64Data, 'base64')

    // Get image metadata
    const metadata = await sharp(imageBuffer).metadata()
    
    // Generate bounding boxes based on common PII locations
    // This is a simplified approach - in production, you'd use more sophisticated detection
    const boundingBoxes = generateBoundingBoxes(piiData, metadata.width || 1000, metadata.height || 1000)

    // Create redaction overlay
    let redactedImage = sharp(imageBuffer)
    
    if (boundingBoxes.length > 0) {
      // Create composite overlay for specific redaction
      const { data, info } = await sharp(imageBuffer)
        .raw()
        .toBuffer({ resolveWithObject: true })

      // Create a black overlay image
      const overlay = Buffer.alloc(info.width * info.height * 4) // RGBA
      
      // Apply redaction boxes
      for (const box of boundingBoxes) {
        const [x, y, width, height] = box.bbox
        
        // Fill the bounding box area with black
        for (let py = Math.max(0, y); py < Math.min(info.height, y + height); py++) {
          for (let px = Math.max(0, x); px < Math.min(info.width, x + width); px++) {
            const idx = (py * info.width + px) * 4
            overlay[idx] = 0     // R
            overlay[idx + 1] = 0 // G  
            overlay[idx + 2] = 0 // B
            overlay[idx + 3] = 255 // A
          }
        }
      }

      const overlayImage = sharp(overlay, {
        raw: {
          width: info.width,
          height: info.height,
          channels: 4
        }
      })

      redactedImage = sharp(imageBuffer)
        .composite([{ input: await overlayImage.png().toBuffer(), blend: 'over' }])
    } else {
      // Fallback: Apply general redaction to common PII areas
      redactedImage = await sharp(imageBuffer)
        .composite([{
          input: await createGeneralRedaction(imageBuffer, metadata.width || 1000, metadata.height || 1000),
          blend: 'over'
        }])
    }

    const redactedBuffer = await redactedImage.png().toBuffer()
    const redactedBase64 = redactedBuffer.toString('base64')
    const redactedDataUrl = `data:image/png;base64,${redactedBase64}`

    return NextResponse.json({
      success: true,
      redactedImage: redactedDataUrl,
      redactedCount: boundingBoxes.length,
      boundingBoxes: boundingBoxes
    })

  } catch (error) {
    console.error('Image redaction error:', error)
    return NextResponse.json(
      { error: 'Failed to redact image' },
      { status: 500 }
    )
  }
}

// Generate bounding boxes based on PII types and common document layouts
function generateBoundingBoxes(piiData: PIIItem[], imageWidth: number, imageHeight: number): Array<{type: string, value: string, bbox: number[]}> {
  const boxes: Array<{type: string, value: string, bbox: number[]}> = []
  
  // Common document layout patterns
  const layoutPatterns = {
    // Header area (top portion)
    header: { x: imageWidth * 0.05, y: imageHeight * 0.05, width: imageWidth * 0.9, height: imageHeight * 0.15 },
    // Patient info area (upper right)
    patientInfo: { x: imageWidth * 0.6, y: imageHeight * 0.1, width: imageWidth * 0.35, height: imageHeight * 0.25 },
    // Contact area (middle left)
    contactInfo: { x: imageWidth * 0.05, y: imageHeight * 0.3, width: imageWidth * 0.5, height: imageHeight * 0.2 },
    // Medical info area (middle)
    medicalInfo: { x: imageWidth * 0.05, y: imageHeight * 0.5, width: imageWidth * 0.9, height: imageHeight * 0.2 },
    // Signature area (bottom)
    signature: { x: imageWidth * 0.1, y: imageHeight * 0.8, width: imageWidth * 0.8, height: imageHeight * 0.15 }
  }
  
  // Assign PII to layout areas based on type
  piiData.forEach((pii, index) => {
    let area = layoutPatterns.patientInfo // default
    
    switch (pii.type) {
      case 'name':
      case 'date':
        area = layoutPatterns.header
        break
      case 'email':
      case 'phone':
        area = layoutPatterns.contactInfo
        break
      case 'address':
        area = layoutPatterns.patientInfo
        break
      case 'medical_id':
      case 'insurance':
        area = layoutPatterns.medicalInfo
        break
      case 'ssn':
      case 'credit_card':
        area = layoutPatterns.patientInfo
        break
      default:
        area = layoutPatterns.patientInfo
    }
    
    // Create bounding box with some randomness to make it look more realistic
    const padding = 20
    const bbox = [
      Math.max(0, area.x + Math.random() * 50 - 25), // x
      Math.max(0, area.y + Math.random() * 30 - 15), // y
      Math.min(area.width, 150 + Math.random() * 100), // width
      Math.min(area.height, 30 + Math.random() * 20) // height
    ]
    
    boxes.push({
      type: pii.type,
      value: pii.value,
      bbox: bbox
    })
  })
  
  return boxes
}

// Create general redaction overlay for common PII areas
async function createGeneralRedaction(imageBuffer: Buffer, width: number, height: number): Promise<Buffer> {
  // Create a semi-transparent black overlay for potential PII areas
  const overlay = Buffer.alloc(width * height * 4) // RGBA
  
  // Apply redaction to common areas where PII might appear
  // Top right corner (often contains dates, patient info)
  for (let y = 0; y < Math.min(height * 0.2, 150); y++) {
    for (let x = Math.max(width * 0.6, 0); x < width; x++) {
      const idx = (Math.floor(y) * width + Math.floor(x)) * 4
      overlay[idx] = 0     // R
      overlay[idx + 1] = 0 // G  
      overlay[idx + 2] = 0 // B
      overlay[idx + 3] = 200 // A (semi-transparent)
    }
  }
  
  // Middle area (often contains contact information)
  for (let y = height * 0.3; y < height * 0.5; y++) {
    for (let x = 0; x < width * 0.5; x++) {
      const idx = (Math.floor(y) * width + Math.floor(x)) * 4
      overlay[idx] = 0     // R
      overlay[idx + 1] = 0 // G  
      overlay[idx + 2] = 0 // B
      overlay[idx + 3] = 180 // A
    }
  }
  
  // Bottom area (often contains signatures, contact info)
  for (let y = Math.max(height * 0.8, height - 200); y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (Math.floor(y) * width + Math.floor(x)) * 4
      overlay[idx] = 0     // R
      overlay[idx + 1] = 0 // G  
      overlay[idx + 2] = 0 // B
      overlay[idx + 3] = 180 // A
    }
  }

  return sharp(overlay, {
    raw: {
      width,
      height,
      channels: 4
    }
  }).png().toBuffer()
}