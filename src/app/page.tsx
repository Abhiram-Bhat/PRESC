'use client'

import { useState, useCallback } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Separator } from '@/components/ui/separator'
import { Upload, FileText, Eye, Shield, CheckCircle, AlertCircle, Loader2, Download } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'

interface OCRResult {
  id: string
  originalText: string
  cleanedText: string
  extractedPII: {
    type: string
    value: string
    confidence: number
  }[]
  processedImage?: string
  redactedImage?: string
  processingTime: number
}

interface ProcessingStep {
  name: string
  status: 'pending' | 'processing' | 'completed' | 'error'
  progress: number
  error?: string
}

export default function OCRPipeline() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [isProcessing, setIsProcessing] = useState(false)
  const [results, setResults] = useState<OCRResult | null>(null)
  const [processingSteps, setProcessingSteps] = useState<ProcessingStep[]>([
    { name: 'Image Upload & Validation', status: 'pending', progress: 0 },
    { name: 'Image Preprocessing', status: 'pending', progress: 0 },
    { name: 'OCR Text Extraction', status: 'pending', progress: 0 },
    { name: 'Text Cleaning & Normalization', status: 'pending', progress: 0 },
    { name: 'PII Detection & Extraction', status: 'pending', progress: 0 },
    { name: 'Optional Image Redaction', status: 'pending', progress: 0 }
  ])
  const { toast } = useToast()

  const loadSampleImage = useCallback(async (filename: string) => {
    try {
      const response = await fetch(`/${filename}`)
      if (!response.ok) throw new Error('Sample image not found')
      
      const blob = await response.blob()
      const file = new File([blob], filename, { type: 'image/jpeg' })
      
      setSelectedFile(file)
      const url = URL.createObjectURL(file)
      setPreviewUrl(url)
      setResults(null)
      
      toast({
        title: 'Sample Image Loaded',
        description: `Loaded ${filename.replace('-example', '').replace('.jpg', '').replace('-', ' ')}`,
      })
    } catch (error) {
      toast({
        title: 'Failed to Load Sample',
        description: 'Could not load the sample image',
        variant: 'destructive'
      })
    }
  }, [toast])

  const handleFileSelect = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      toast({
        title: 'Invalid file type',
        description: 'Please select an image file (JPEG, PNG, etc.)',
        variant: 'destructive'
      })
      return
    }

    if (file.size > 10 * 1024 * 1024) { // 10MB limit
      toast({
        title: 'File too large',
        description: 'Please select an image smaller than 10MB',
        variant: 'destructive'
      })
      return
    }

    setSelectedFile(file)
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    setResults(null)
  }, [toast])

  const updateProcessingStep = useCallback((stepIndex: number, status: ProcessingStep['status'], progress: number, error?: string) => {
    setProcessingSteps(prev => {
      const updated = [...prev]
      updated[stepIndex] = { ...updated[stepIndex], status, progress, error }
      return updated
    })
  }, [])

  const processImage = useCallback(async () => {
    if (!selectedFile) return

    setIsProcessing(true)
    setProcessingSteps(prev => prev.map(step => ({ ...step, status: 'pending', progress: 0, error: undefined })))

    try {
      const formData = new FormData()
      formData.append('image', selectedFile)

      // Step 1: Upload & Validation
      updateProcessingStep(0, 'processing', 50)
      await new Promise(resolve => setTimeout(resolve, 500))
      updateProcessingStep(0, 'completed', 100)

      // Step 2: Preprocessing
      updateProcessingStep(1, 'processing', 25)
      const preprocessResponse = await fetch('/api/ocr/preprocess', {
        method: 'POST',
        body: formData
      })
      
      if (!preprocessResponse.ok) throw new Error('Preprocessing failed')
      updateProcessingStep(1, 'completed', 100)

      // Step 3: OCR Extraction
      updateProcessingStep(2, 'processing', 25)
      const ocrResponse = await fetch('/api/ocr/extract', {
        method: 'POST',
        body: formData
      })
      
      if (!ocrResponse.ok) throw new Error('OCR extraction failed')
      const ocrData = await ocrResponse.json()
      updateProcessingStep(2, 'completed', 100)

      // Step 4: Text Cleaning
      updateProcessingStep(3, 'processing', 25)
      const cleanResponse = await fetch('/api/ocr/clean', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: ocrData.text })
      })
      
      if (!cleanResponse.ok) throw new Error('Text cleaning failed')
      const cleanData = await cleanResponse.json()
      updateProcessingStep(3, 'completed', 100)

      // Step 5: PII Detection
      updateProcessingStep(4, 'processing', 25)
      const piiResponse = await fetch('/api/ocr/detect-pii', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: cleanData.cleanedText })
      })
      
      if (!piiResponse.ok) throw new Error('PII detection failed')
      const piiData = await piiResponse.json()
      updateProcessingStep(4, 'completed', 100)

      // Step 6: Optional Redaction
      updateProcessingStep(5, 'processing', 25)
      const redactResponse = await fetch('/api/ocr/redact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          imageBase64: ocrData.processedImage,
          piiData: piiData.extractedPII 
        })
      })
      
      let redactedImage = undefined
      if (redactResponse.ok) {
        const redactData = await redactResponse.json()
        redactedImage = redactData.redactedImage
      }
      updateProcessingStep(5, 'completed', 100)

      // Compile results
      const result: OCRResult = {
        id: Date.now().toString(),
        originalText: ocrData.text,
        cleanedText: cleanData.cleanedText,
        extractedPII: piiData.extractedPII,
        processedImage: ocrData.processedImage,
        redactedImage,
        processingTime: Date.now()
      }

      setResults(result)
      toast({
        title: 'Processing Complete',
        description: `Successfully extracted ${piiData.extractedPII.length} PII items`,
      })

    } catch (error) {
      console.error('Processing error:', error)
      toast({
        title: 'Processing Failed',
        description: error instanceof Error ? error.message : 'An unknown error occurred',
        variant: 'destructive'
      })
      
      // Mark current step as failed
      setProcessingSteps(prev => {
        const failedIndex = prev.findIndex(step => step.status === 'processing')
        if (failedIndex !== -1) {
          const updated = [...prev]
          updated[failedIndex] = { 
            ...updated[failedIndex], 
            status: 'error', 
            error: error instanceof Error ? error.message : 'Unknown error'
          }
          return updated
        }
        return prev
      })
    } finally {
      setIsProcessing(false)
    }
  }, [selectedFile, toast, updateProcessingStep])

  const downloadResult = useCallback((type: 'original' | 'cleaned' | 'pii' | 'redacted') => {
    if (!results) return

    let content = ''
    let filename = ''

    switch (type) {
      case 'original':
        content = results.originalText
        filename = 'original-text.txt'
        break
      case 'cleaned':
        content = results.cleanedText
        filename = 'cleaned-text.txt'
        break
      case 'pii':
        content = JSON.stringify(results.extractedPII, null, 2)
        filename = 'extracted-pii.json'
        break
      case 'redacted':
        if (results.redactedImage) {
          const link = document.createElement('a')
          link.href = results.redactedImage
          link.download = 'redacted-image.png'
          link.click()
          return
        }
        return
    }

    const blob = new Blob([content], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    URL.revokeObjectURL(url)
  }, [results])

  const getPIITypeColor = (type: string) => {
    switch (type.toLowerCase()) {
      case 'email': return 'bg-blue-100 text-blue-800'
      case 'phone': return 'bg-green-100 text-green-800'
      case 'ssn': return 'bg-red-100 text-red-800'
      case 'credit_card': return 'bg-purple-100 text-purple-800'
      case 'name': return 'bg-yellow-100 text-yellow-800'
      case 'address': return 'bg-orange-100 text-orange-800'
      case 'date': return 'bg-pink-100 text-pink-800'
      default: return 'bg-gray-100 text-gray-800'
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-4">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="text-center space-y-2">
          <h1 className="text-4xl font-bold text-slate-900">Document PII Scanner</h1>
          <p className="text-lg text-slate-600">
            Upload handwritten documents to automatically find and protect sensitive information
          </p>
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Upload Section */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="h-5 w-5" />
                Document Upload
              </CardTitle>
              <CardDescription>
                Upload handwritten JPEG images for text scanning
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Sample Images */}
              <div className="space-y-3">
                <h4 className="font-medium text-slate-700">Try Sample Images:</h4>
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadSampleImage('medical-form-example.jpg')}
                    disabled={isProcessing}
                    className="text-xs h-auto p-2 flex flex-col items-center gap-1"
                  >
                    <FileText className="h-4 w-4" />
                    Medical Form
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadSampleImage('prescription-note-example.jpg')}
                    disabled={isProcessing}
                    className="text-xs h-auto p-2 flex flex-col items-center gap-1"
                  >
                    <FileText className="h-4 w-4" />
                    Prescription
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadSampleImage('clinic-form-example.jpg')}
                    disabled={isProcessing}
                    className="text-xs h-auto p-2 flex flex-col items-center gap-1"
                  >
                    <FileText className="h-4 w-4" />
                    Clinic Form
                  </Button>
                </div>
              </div>

              <Separator />

              {/* File Upload */}
              <div className="border-2 border-dashed border-slate-300 rounded-lg p-8 text-center hover:border-slate-400 transition-colors">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileSelect}
                  className="hidden"
                  id="file-upload"
                  disabled={isProcessing}
                />
                <label htmlFor="file-upload" className="cursor-pointer">
                  <Upload className="h-12 w-12 mx-auto mb-4 text-slate-400" />
                  <p className="text-lg font-medium text-slate-700">
                    {selectedFile ? selectedFile.name : 'Click to upload or drag and drop'}
                  </p>
                  <p className="text-sm text-slate-500">
                    JPEG, PNG, GIF up to 10MB
                  </p>
                </label>
              </div>

              {/* Preview */}
              {previewUrl && (
                <div className="space-y-2">
                  <h4 className="font-medium text-slate-700">Preview:</h4>
                  <div className="rounded-lg overflow-hidden border">
                    <img 
                      src={previewUrl} 
                      alt="Preview" 
                      className="w-full h-auto max-h-64 object-contain bg-slate-50"
                    />
                  </div>
                </div>
              )}

              {/* Process Button */}
              <Button 
                onClick={processImage}
                disabled={!selectedFile || isProcessing}
                className="w-full"
                size="lg"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Shield className="h-4 w-4 mr-2" />
                    Extract PII
                  </>
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Processing Steps */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                Processing Pipeline
              </CardTitle>
              <CardDescription>
                Real-time progress of document scanning and PII detection
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {processingSteps.map((step, index) => (
                  <div key={index} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {step.status === 'pending' && <div className="h-4 w-4 rounded-full border-2 border-slate-300" />}
                        {step.status === 'processing' && <Loader2 className="h-4 w-4 animate-spin text-blue-500" />}
                        {step.status === 'completed' && <CheckCircle className="h-4 w-4 text-green-500" />}
                        {step.status === 'error' && <AlertCircle className="h-4 w-4 text-red-500" />}
                        <span className={`text-sm font-medium ${
                          step.status === 'error' ? 'text-red-600' : 'text-slate-700'
                        }`}>
                          {step.name}
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">{step.progress}%</span>
                    </div>
                    <Progress value={step.progress} className="h-2" />
                    {step.error && (
                      <Alert variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertDescription>{step.error}</AlertDescription>
                      </Alert>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Results Section */}
        {results && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Eye className="h-5 w-5" />
                Extraction Results
              </CardTitle>
              <CardDescription>
                Extracted text and identified PII from your document
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="pii" className="w-full">
                <TabsList className="grid w-full grid-cols-4">
                  <TabsTrigger value="pii">PII Found</TabsTrigger>
                  <TabsTrigger value="text">Extracted Text</TabsTrigger>
                  <TabsTrigger value="images">Images</TabsTrigger>
                  <TabsTrigger value="raw">Raw Data</TabsTrigger>
                </TabsList>

                {/* PII Results */}
                <TabsContent value="pii" className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">
                      Found {results.extractedPII.length} PII items
                    </h3>
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => downloadResult('pii')}
                    >
                      <Download className="h-4 w-4 mr-2" />
                      Download JSON
                    </Button>
                  </div>
                  
                  {results.extractedPII.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {results.extractedPII.map((pii, index) => (
                        <div key={index} className="border rounded-lg p-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <Badge className={getPIITypeColor(pii.type)}>
                              {pii.type}
                            </Badge>
                            <span className="text-xs text-slate-500">
                              {Math.round(pii.confidence * 100)}% confidence
                            </span>
                          </div>
                          <p className="text-sm font-mono bg-slate-50 p-2 rounded">
                            {pii.value}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Alert>
                      <CheckCircle className="h-4 w-4" />
                      <AlertDescription>
                        No PII detected in the document
                      </AlertDescription>
                    </Alert>
                  )}
                </TabsContent>

                {/* Text Results */}
                <TabsContent value="text" className="space-y-4">
                  <div className="flex items-center gap-2">
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => downloadResult('original')}
                    >
                      <Download className="h-4 w-4 mr-2" />
                      Original
                    </Button>
                    <Button 
                      variant="outline" 
                      size="sm"
                      onClick={() => downloadResult('cleaned')}
                    >
                      <Download className="h-4 w-4 mr-2" />
                      Cleaned
                    </Button>
                  </div>
                  
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div>
                      <h4 className="font-medium mb-2">Original OCR Text:</h4>
                      <ScrollArea className="h-64 w-full border rounded-lg p-3">
                        <pre className="text-sm whitespace-pre-wrap font-mono">
                          {results.originalText}
                        </pre>
                      </ScrollArea>
                    </div>
                    
                    <div>
                      <h4 className="font-medium mb-2">Cleaned Text:</h4>
                      <ScrollArea className="h-64 w-full border rounded-lg p-3">
                        <pre className="text-sm whitespace-pre-wrap font-mono">
                          {results.cleanedText}
                        </pre>
                      </ScrollArea>
                    </div>
                  </div>
                </TabsContent>

                {/* Images */}
                <TabsContent value="images" className="space-y-4">
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {results.processedImage && (
                      <div>
                        <h4 className="font-medium mb-2">Processed Image:</h4>
                        <div className="border rounded-lg overflow-hidden">
                          <img 
                            src={results.processedImage} 
                            alt="Processed" 
                            className="w-full h-auto max-h-96 object-contain bg-slate-50"
                          />
                        </div>
                      </div>
                    )}
                    
                    {results.redactedImage && (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <h4 className="font-medium">Redacted Image:</h4>
                          <Button 
                            variant="outline" 
                            size="sm"
                            onClick={() => downloadResult('redacted')}
                          >
                            <Download className="h-4 w-4 mr-2" />
                            Download
                          </Button>
                        </div>
                        <div className="border rounded-lg overflow-hidden">
                          <img 
                            src={results.redactedImage} 
                            alt="Redacted" 
                            className="w-full h-auto max-h-96 object-contain bg-slate-50"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* Raw Data */}
                <TabsContent value="raw">
                  <ScrollArea className="h-96 w-full border rounded-lg p-4">
                    <pre className="text-xs whitespace-pre-wrap font-mono">
                      {JSON.stringify(results, null, 2)}
                    </pre>
                  </ScrollArea>
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}