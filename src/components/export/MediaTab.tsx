import React from 'react';
import { InstantExports } from './InstantExports';
import { OfflineExportCard } from './OfflineExportCard';

type MediaTabProps = React.ComponentProps<typeof OfflineExportCard> & React.ComponentProps<typeof InstantExports>;

/** "MP4 / GIF / ZIP / PNG" tab: offline broadcast exports plus the instant exports grid. */
export const MediaTab: React.FC<MediaTabProps> = ({
  frameOptions,
  recording,
  recordSeconds,
  onToggleRecord,
  onDownloadPng,
  onDownloadSvg,
  onDownloadTxt,
  onDownloadCellGridJson,
  ...card
}) => (
  <div className="space-y-4">
    {/* Broadcast Offline MP4 / GIF / PNG Sequence ZIP Section */}
    <OfflineExportCard {...card} />

    {/* Instant Exports Grid */}
    <InstantExports
      frameOptions={frameOptions}
      recording={recording}
      recordSeconds={recordSeconds}
      onToggleRecord={onToggleRecord}
      onDownloadPng={onDownloadPng}
      onDownloadSvg={onDownloadSvg}
      onDownloadTxt={onDownloadTxt}
      onDownloadCellGridJson={onDownloadCellGridJson}
    />
  </div>
);
