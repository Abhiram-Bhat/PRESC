import { NextRequest, NextResponse } from 'next/server'

interface ExtractedPII {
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
    const { text } = await request.json()
    
    if (!text || typeof text !== 'string') {
      return NextResponse.json(
        { error: 'No text provided for PII detection' },
        { status: 400 }
      )
    }

    const extractedPII: ExtractedPII[] = []
    
    // Email detection
    const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g
    let match
    while ((match = emailRegex.exec(text)) !== null) {
      extractedPII.push({
        type: 'email',
        value: match[0],
        confidence: 0.95,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }
    
    // Phone number detection (various formats)
    const phoneRegex = /(\+?1[-.\s]?)?\(?([0-9]{3})\)?[-.\s]?([0-9]{3})[-.\s]?([0-9]{4})/g
    while ((match = phoneRegex.exec(text)) !== null) {
      extractedPII.push({
        type: 'phone',
        value: match[0],
        confidence: 0.90,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }
    
    // Social Security Number detection
    const ssnRegex = /\b\d{3}-\d{2}-\d{4}\b/g
    while ((match = ssnRegex.exec(text)) !== null) {
      extractedPII.push({
        type: 'ssn',
        value: match[0],
        confidence: 0.98,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }
    
    // Credit card detection (simplified pattern)
    const creditCardRegex = /\b(?:\d{4}[-\s]?){3}\d{4}\b/g
    while ((match = creditCardRegex.exec(text)) !== null) {
      // Basic Luhn algorithm check for credit card validity
      const cardNumber = match[0].replace(/[-\s]/g, '')
      if (isValidCreditCard(cardNumber)) {
        extractedPII.push({
          type: 'credit_card',
          value: match[0],
          confidence: 0.85,
          position: { start: match.index, end: match.index + match[0].length }
        })
      }
    }
    
    // Date of Birth detection
    const dobRegex = /\b(?:DOB|Date of Birth|Birth Date)[:\s]*\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}|\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})\b/gi
    while ((match = dobRegex.exec(text)) !== null) {
      const dateMatch = match[1] || match[0]
      extractedPII.push({
        type: 'date',
        value: dateMatch,
        confidence: 0.80,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }
    
    // General date detection
    const dateRegex = /\b(0[1-9]|1[0-2])\/(0[1-9]|[12][0-9]|3[01])\/\d{4}\b|\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}\b/gi
    while ((match = dateRegex.exec(text)) !== null) {
      extractedPII.push({
        type: 'date',
        value: match[0],
        confidence: 0.70,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }
    
    // Address detection
    const addressRegex = /\d+\s+([A-Z][a-z]*\s*)+(Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr|Court|Ct|Way|Place|Pl)\s*,\s*[A-Z][a-z]*\s*,\s*[A-Z]{2}\s*\d{5}/gi
    while ((match = addressRegex.exec(text)) !== null) {
      extractedPII.push({
        type: 'address',
        value: match[0],
        confidence: 0.85,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }
    
    // Name detection (simplified - looks for "Name:" patterns)
    const nameRegex = /(?:Name|Patient|Full Name|First Name|Last Name)[:\s]*\s*([A-Z][a-z]+\s+[A-Z][a-z]+)/gi
    while ((match = nameRegex.exec(text)) !== null) {
      extractedPII.push({
        type: 'name',
        value: match[1],
        confidence: 0.75,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }
    
    // Medical ID detection
    const medicalIdRegex = /(?:Medical ID|Patient ID|MRN|Chart #|Account #)[:\s]*\s*([A-Z0-9]{6,12})/gi
    while ((match = medicalIdRegex.exec(text)) !== null) {
      extractedPII.push({
        type: 'medical_id',
        value: match[1],
        confidence: 0.80,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }
    
    // Insurance ID detection
    const insuranceIdRegex = /(?:Insurance|Policy|Group|Member)[:\s]*\s*([A-Z0-9]{8,15})/gi
    while ((match = insuranceIdRegex.exec(text)) !== null) {
      extractedPII.push({
        type: 'insurance',
        value: match[1],
        confidence: 0.80,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }
    
    // Driver's License detection
    const licenseRegex = /(?:Driver'?s? License|DL)[:\s]*\s*([A-Z0-9]{8,12})/gi
    while ((match = licenseRegex.exec(text)) !== null) {
      extractedPII.push({
        type: 'drivers_license',
        value: match[1],
        confidence: 0.85,
        position: { start: match.index, end: match.index + match[0].length }
      })
    }

    // Remove duplicates and low-confidence items
    const uniquePII = extractedPII.filter((pii, index, self) => 
      index === self.findIndex(p => p.value === pii.value && p.type === pii.type) &&
      pii.confidence >= 0.6
    )

    // Sort by confidence (highest first)
    uniquePII.sort((a, b) => b.confidence - a.confidence)

    return NextResponse.json({
      success: true,
      extractedPII: uniquePII,
      totalFound: uniquePII.length,
      textLength: text.length
    })

  } catch (error) {
    console.error('PII detection error:', error)
    return NextResponse.json(
      { error: 'Failed to detect PII' },
      { status: 500 }
    )
  }
}

// Basic Luhn algorithm for credit card validation
function isValidCreditCard(cardNumber: string): boolean {
  let sum = 0
  let isEven = false
  
  for (let i = cardNumber.length - 1; i >= 0; i--) {
    let digit = parseInt(cardNumber[i])
    
    if (isEven) {
      digit *= 2
      if (digit > 9) {
        digit -= 9
      }
    }
    
    sum += digit
    isEven = !isEven
  }
  
  return sum % 10 === 0
}