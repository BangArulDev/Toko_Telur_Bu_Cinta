export function Brand() {
  return (
    <span className="inline-flex items-center gap-2 sm:gap-3 whitespace-nowrap text-primary">
      <span
        aria-hidden="true"
        className="block h-9 w-7 shrink-0 bg-linear-130 from-[#ead4ab] to-[#b78a51] [border-radius:50%_50%_46%_46%/60%_60%_40%_40%]"
      />
      <span className="font-serif text-xl sm:text-2xl leading-none font-semibold">
        Bu Cinta
        <span className="mt-1.5 block font-sans text-[10px] font-normal tracking-[0.22em] text-brand">
          TOKO TELUR
        </span>
      </span>
    </span>
  );
}
