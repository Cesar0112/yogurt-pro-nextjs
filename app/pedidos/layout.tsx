import React, { ReactNode } from "react";

const PetitionsLayout = ({ children }: { children: ReactNode }) => {
  return (
    <html lang="en" className={` h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
};

export default PetitionsLayout;
