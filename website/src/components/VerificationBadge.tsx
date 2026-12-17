'use client';

import React from 'react';

interface VerificationBadgeProps {
  verifiedStatus?: number;
  documentSubmit?: number;
  documentApproveDate?: string | null;
  modifiedDate?: string | null;
  verificationDescription?: string | null;
}

export const VerificationBadge: React.FC<VerificationBadgeProps> = () => {
  // Owner decision (15 Dec 2026): Remove "Verified" / "Verified by Propira.com"
  // badges from all public website pages for now.
  return null;
};
