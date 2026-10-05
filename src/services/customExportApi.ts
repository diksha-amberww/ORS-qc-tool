import type { CustomExcelExportRequest, CustomExcelExportResponse } from '../types/customExport'
import { downloadBase64File } from '../utils/downloadBinary'
import { generateCustomExcelInProcess } from './customExport/generateCustomExcel'

function exportBridge() {
  return typeof window !== 'undefined' ? window.electronAPI?.export : undefined
}

export async function generateCustomExcel(
  request: CustomExcelExportRequest,
): Promise<CustomExcelExportResponse> {
  const bridge = exportBridge()
  if (bridge?.generateCustomExcel) {
    const result = await bridge.generateCustomExcel(request)
    if (result.ok && result.base64 && result.mime) {
      downloadBase64File(result.fileName, result.base64, result.mime)
    }
    return result
  }
  return generateCustomExcelInProcess(request)
}
