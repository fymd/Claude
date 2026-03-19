export interface MediaTask {
  filePath: string;
  options: {
    uploadDir: string;
    addWatermark?: boolean;
  };
  mediaAssetId?: string;
}