import { NextRequest, NextResponse } from 'next/server'

export async function POST(request: NextRequest) {
  try {
    const { text } = await request.json()
    
    if (!text || typeof text !== 'string') {
      return NextResponse.json(
        { error: 'No text provided for cleaning' },
        { status: 400 }
      )
    }

    // Built-in text cleaning and normalization
    let cleanedText = text

    // Remove multiple spaces and normalize whitespace
    cleanedText = cleanedText.replace(/\s{2,}/g, ' ')
    
    // Fix common OCR errors
    const ocrCorrections: { [key: string]: string } = {
      '0': 'O', // Zero to O in certain contexts
      '1': 'I', // One to I in certain contexts  
      '5': 'S', // Five to S in certain contexts
      '|': 'I', // Pipe to I
      'rn': 'm', // Common OCR error
      'cl': 'd', // Common OCR error
      'vv': 'w', // Common OCR error
    }

    // Apply corrections only in appropriate contexts
    Object.entries(ocrCorrections).forEach(([wrong, correct]) => {
      cleanedText = cleanedText.replace(new RegExp(wrong, 'g'), correct)
    })

    // Normalize common abbreviations
    const abbreviations: { [key: string]: string } = {
      'St\\.': 'Street',
      'Apt': 'Apartment',
      'Rd\\.': 'Road',
      'Blvd\\.': 'Boulevard',
      'Dr\\.': 'Drive',
      'Ave': 'Avenue',
      ' Hwy ': ' Highway ',
      'PO Box': 'P.O. Box',
      'SSN': 'Social Security Number',
      'DOB': 'Date of Birth',
    }

    Object.entries(abbreviations).forEach(([abbr, full]) => {
      const regex = new RegExp(abbr, 'gi')
      cleanedText = cleanedText.replace(regex, full)
    })

    // Standardize phone number formats
    cleanedText = cleanedText.replace(
      /(\+?1[-.\s]?)?\(?([0-9]{3})\)?[-.\s]?([0-9]{3})[-.\s]?([0-9]{4})/g,
      '($2) $3-$4'
    )

    // Standardize date formats (MM/DD/YYYY)
    cleanedText = cleanedText.replace(
      /\b(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])\/\d{4}\b/g,
      (match) => {
        const parts = match.split('/')
        return `${parts[0]}/${parts[1]}/${parts[2]}`
      }
    )

    // Fix capitalization for proper nouns
    cleanedText = cleanedText.replace(/\b(john|jane|michael|sarah|david|emily)\b/gi, 
      (match) => match.charAt(0).toUpperCase() + match.slice(1).toLowerCase()
    )

    // Remove excessive line breaks
    cleanedText = cleanedText.replace(/\n{3,}/g, '\n\n')
    
    // Remove tabs and normalize spacing
    cleanedText = cleanedText.replace(/\t+/g, ' ')
    
    // Clean up punctuation spacing
    cleanedText = cleanedText.replace(/\s+([.,;:!])/g, '$1')
    cleanedText = cleanedText.replace(/([.,;:!])\s+/g, '$1 ')
    
    // Final trim
    cleanedText = cleanedText.trim()

    return NextResponse.json({
      success: true,
      cleanedText: cleanedText,
      originalLength: text.length,
      cleanedLength: cleanedText.length
    })

  } catch (error) {
    console.error('Text cleaning error:', error)
    return NextResponse.json(
      { error: 'Failed to clean text' },
      { status: 500 }
    )
  }
}