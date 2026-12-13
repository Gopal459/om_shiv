'use client';

import React, { useState } from 'react';

interface SafeImgProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackSrc?: string;
}

export const SafeImg: React.FC<SafeImgProps> = ({
  src,
  fallbackSrc = '/images/prop-apartment.svg',
  alt = '',
  ...rest
}) => {
  const [failed, setFailed] = useState(false);
  const resolved = !failed && src ? src : fallbackSrc;
  return (
    <img
      {...rest}
      src={resolved}
      alt={alt}
      onError={() => {
        if (!failed) setFailed(true);
      }}
    />
  );
};
