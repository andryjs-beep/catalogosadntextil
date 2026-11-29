import DOMPurify from 'isomorphic-dompurify';
/**
 * Detalle de Producto - Diseño tipo Landing Page
 */
import { notFound } from 'next/navigation';
import dbConnect from '@/lib/db';
import { Tenant, Collection, Product, TenantProduct, TenantCollection } from '@/lib/models';
import { ImageGallery } from '@/components/ImageGallery';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { AnalyticsTracker } from '@/components/AnalyticsTracker';
import { ArrowLeft, CheckCircle, MapPin, ExternalLink } from 'lucide-react';
import { LandingPageLayout } from '@/components/LandingPageLayout';
import { SizeGuideModal } from '@/components/SizeGuideModal';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getAbsoluteImageUrl } from '@/lib/utils/metadata';
import type { GalleryMode } from '@/lib/models/TenantProduct';

// Tipos para los datos con lean()
interface TenantData {
    _id: { toString(): string };
    slug: string;
    socialLinks: {
        whatsappLink: string;
        address?: string;
        googleMapsLink?: string;
        locationImage?: string;
    };
    globalTexts: { ctaButtonText: string };
    branding: {
        primaryColor: string;
        secondaryColor: string;
        logo?: string;
    };
}

interface CollectionData {
    _id: { toString(): string };
    name: string;
    slug: string;
    productIds: Array<{ toString(): string }>;
    resellerDetails?: {
        enabled?: boolean;
        adultSizes?: string;
        kidsSizes?: string;
        material?: string;
        printMethod?: string;
        delivery?: string;
        extraNote?: string;
        sizeGuideDama?: string;
        sizeGuideCaballero?: string;
        sizeGuideNinos?: string;
        sizeGuideOversizeDama?: string;
    };
}

interface ProductData {
    _id: { toString(): string };
    slug?: string;
    name: string;
    description?: string;
    images: string[];
}

interface TenantCollectionData {
    ctaButtonText: string;
    landingPageSections?: any;
}

interface CustomizationData {
    customTitle?: string;
    customName?: string;
    customPrice?: string;
    customDescription?: string;
    ctaText?: string;
    ctaSubtext?: string;
    footerNote?: string;
    galleryMode?: GalleryMode;
    sliderSpeed?: number;
    tieredPricing?: Array<{
        unitCount: number;
        label?: string;
        price: string;
        enabled: boolean;
    }>;
    showLocation?: boolean;
    useLandingLayout?: boolean;
    landingContent?: {
        headline?: string;
        subheadline?: string;
        features?: Array<{
            icon: string;
            title: string;
            description: string;
        }>;
        faq?: Array<{
            question: string;
            answer: string;
        }>;
    };
}

async function getProductData(
    tenantSlug: string,
    collectionSlug: string,
    productIdOrSlug: string
) {
    await dbConnect();

    const tenant = (await Tenant.findOne({ slug: tenantSlug, isActive: true }).lean()) as unknown as TenantData | null;
    if (!tenant) return null;

    const collection = (await Collection.findOne({ slug: collectionSlug }).lean()) as unknown as CollectionData | null;
    if (!collection) return null;

    // Buscar por ID o por Slug
    const isObjectId = /^[0-9a-fA-F]{24}$/.test(productIdOrSlug);
    const productQuery = isObjectId
        ? { _id: productIdOrSlug }
        : { slug: productIdOrSlug };

    const product = (await Product.findOne(productQuery).lean()) as unknown as ProductData | null;
    if (!product) return null;

    // Verificar que el producto está en la colección (usando string para comparar)
    const productIdStr = product._id.toString();
    const isInCollection = collection.productIds.some(
        (id) => id.toString() === productIdStr
    );
    if (!isInCollection) return null;

    // Verificar colección publicada para este tenant
    const tenantCollection = (await TenantCollection.findOne({
        tenantId: tenant._id,
        collectionId: collection._id,
        isPublished: true,
    }).lean()) as unknown as TenantCollectionData | null;
    if (!tenantCollection) return null;

    // Obtener personalización
    const customization = (await TenantProduct.findOne({
        tenantId: tenant._id,
        productId: product._id,
    }).lean()) as unknown as CustomizationData | null;

    return {
        tenant,
        collection,
        product,
        customization,
        tenantCollection,
    };
}

export async function generateMetadata({
    params,
}: {
    params: Promise<{ tenantSlug: string; collectionSlug: string; productId: string }>;
}): Promise<Metadata> {
    const { tenantSlug, collectionSlug, productId } = await params;
    const data = await getProductData(tenantSlug, collectionSlug, productId);

    if (!data) {
        return { title: 'Producto no encontrado' };
    }

    const { tenant, product, customization, collection } = data;
    const productName = customization?.customName || product.name;
    const title = `${productName} | ${collection.name}`;
    const description = customization?.customDescription || `Ver detalles de ${productName}`;

    // URLs absolutas
    const imagePath = product.images[0];
    const imageUrl = await getAbsoluteImageUrl(imagePath);
    const fallbackLogo = await getAbsoluteImageUrl(tenant.branding?.logo);

    return {
        title,
        description,
        openGraph: {
            title,
            description,
            images: imageUrl ? [imageUrl] : (fallbackLogo ? [fallbackLogo] : []),
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            images: imageUrl ? [imageUrl] : (fallbackLogo ? [fallbackLogo] : []),
        },
    };
}

// Parsear descripción con viñetas
function parseDescription(text: string) {
    const lines = text.split('\n').filter((line) => line.trim());
    return lines.map((line) => {
        // Si empieza con - o • o ✓ o ✔, es una viñeta
        const isBullet = /^[-•✓✔■□▪▫]\s*/.test(line);
        const cleanLine = line.replace(/^[-•✓✔■□▪▫]\s*/, '').trim();
        return { text: cleanLine, isBullet };
    });
}

export default async function ProductDetailPage({
    params,
}: {
    params: Promise<{ tenantSlug: string; collectionSlug: string; productId: string }>;
}) {
    const { tenantSlug, collectionSlug, productId } = await params;
    const data = await getProductData(tenantSlug, collectionSlug, productId);

    if (!data) {
        notFound();
    }

    const { tenant, collection, product, customization, tenantCollection } = data;

    // Valores con fallbacks
    const productTitle = customization?.customTitle || '';
    const productName = customization?.customName || product.name;
    const productPrice = customization?.customPrice || '';
    // Descripción base del producto o personalizada
    const baseDescription = product.description || '';
    const finalDescription = customization?.customDescription || baseDescription;

    // Procesar descripción para viñetas
    const descriptionItems = finalDescription
        ? finalDescription.split('\n').filter(line => line.trim()).map(line => ({
            text: line.replace(/^-\s*/, '').trim(),
            isBullet: line.trim().startsWith('-'),
        }))
        : [];

    const ctaText = customization?.ctaText || tenant.globalTexts?.ctaButtonText || 'Contactar';
    const ctaSubtext = customization?.ctaSubtext || '';
    const footerNote = customization?.footerNote || '';
    const galleryMode = customization?.galleryMode || 'album';
    const sliderSpeed = customization?.sliderSpeed || 3;
    const showProductLocation = customization?.showLocation !== false; // Default true

    if (customization?.useLandingLayout) {
        return (
            <LandingPageLayout
                tenant={tenant as any}
                tenantCollection={{
                    ...tenantCollection,
                    collectionId: collection,
                    landingPageSections: {
                        ...tenantCollection.landingPageSections,
                        hero: {
                            ...tenantCollection.landingPageSections?.hero,
                            headline: customization.landingContent?.headline || productTitle || productName,
                            subheadline: customization.landingContent?.subheadline || '',
                        },
                        benefits: customization.landingContent?.features?.length
                            ? { items: customization.landingContent.features }
                            : tenantCollection.landingPageSections?.benefits,
                        faq: customization.landingContent?.faq?.length
                            ? customization.landingContent.faq
                            : tenantCollection.landingPageSections?.faq,
                    }
                }}
                products={[{
                    ...product,
                    customName: productName,
                    customPrice: productPrice,
                    tieredPricing: customization.tieredPricing,
                    landingContent: customization.landingContent,
                    useLandingLayout: customization.useLandingLayout,
                    customDescription: finalDescription
                }]}
                tenantSlug={tenantSlug}
                collectionSlug={collectionSlug}
            />
        );
    }

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: productName,
        description: finalDescription,
        image: product.images,
        offers: {
            '@type': 'Offer',
            priceCurrency: 'USD',
            price: productPrice ? productPrice.replace(/[^0-9.]/g, '') || '0' : '0',
            availability: 'https://schema.org/InStock',
        },
    };

    return (
        <div className="min-h-screen bg-slate-50">
            {/* Schema.org Structured Data for Google Rich Snippets */}
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
            />

            {/* Analytics Tracker */}
            <AnalyticsTracker
                tenantId={tenant._id.toString()}
                type="product_view"
                collectionId={collection._id.toString()}
                productId={product._id.toString()}
            />

            {/* Header con título destacado */}
            {productTitle && (
                <div
                    className="text-white py-6 px-4"
                    style={{
                        background: `linear-gradient(135deg, ${tenant.branding.primaryColor || '#1e293b'}, ${tenant.branding.secondaryColor || '#0f172a'})`
                    }}
                >
                    <div className="container mx-auto text-center">
                        <h1 className="text-2xl md:text-3xl font-bold uppercase tracking-wide">
                            {productTitle}
                        </h1>
                    </div>
                </div>
            )}

            <div className="container mx-auto px-4 py-6">
                {/* Navegación */}
                <Link
                    href={`/${collectionSlug}`}
                    className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900 mb-6 transition-colors"
                >
                    <ArrowLeft className="h-4 w-4" />
                    Volver a {collection.name}
                </Link>

                <div className="flex flex-col gap-8 max-w-4xl mx-auto">
                    {/* Galería de imágenes - ARRIBA */}
                    <div className="w-full">
                        <ImageGallery
                            images={product.images}
                            mode={galleryMode}
                            sliderSpeed={sliderSpeed}
                            productName={productName}
                        />
                    </div>

                    {/* Información del producto - ABAJO */}
                    <div className="space-y-8 bg-white rounded-3xl p-6 md:p-10 shadow-xl border border-slate-100">
                        {/* Nombre y precio */}
                        <div className="text-center space-y-4">
                            <h2 className="text-3xl md:text-5xl font-black text-slate-900 leading-tight">
                                {customization?.useLandingLayout && customization.landingContent?.headline
                                    ? customization.landingContent.headline
                                    : productName}
                            </h2>

                            {/* Subheadline Enriquecida (Silicon Valley style) */}
                            {customization?.useLandingLayout && customization.landingContent?.subheadline && (
                                <div
                                    className="text-lg md:text-2xl text-slate-500 font-medium max-w-2xl mx-auto"
                                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(customization.landingContent.subheadline) }}
                                />
                            )}

                            {/* Visualización de Precios Multinivel */}
                            {customization?.tieredPricing && customization.tieredPricing.some(t => t.enabled) ? (
                                <div className="space-y-6">
                                    <div className="flex flex-wrap justify-center gap-4">
                                        {customization.tieredPricing.filter(t => t.enabled).map((tier) => (
                                            <div
                                                key={tier.unitCount}
                                                className="bg-white border-2 rounded-2xl p-4 text-center transition-all hover:scale-110 hover:shadow-xl relative overflow-hidden group min-w-[120px]"
                                                style={{
                                                    borderColor: tenant.branding.primaryColor + '40',
                                                    boxShadow: `0 10px 20px -5px ${tenant.branding.primaryColor}20`
                                                }}
                                            >
                                                <div
                                                    className="absolute top-0 left-0 w-full h-1 opacity-20 group-hover:opacity-100 transition-opacity"
                                                    style={{ backgroundColor: tenant.branding.primaryColor }}
                                                />
                                                <div className="text-[11px] font-black uppercase tracking-wider text-slate-500 mb-1">
                                                    {tier.label || (tier.unitCount === 1 ? '1 Unidad' : `${tier.unitCount} Unidades`)}
                                                </div>
                                                <div
                                                    className="text-3xl font-black tenant-gradient-text"
                                                    style={{ color: tenant.branding.primaryColor || '#3b82f6' }}
                                                >
                                                    {tier.price}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="inline-flex items-center gap-2 bg-slate-100 px-4 py-2 rounded-full">
                                        <span className="text-[10px] font-bold text-slate-500 uppercase tracking-tighter">
                                            🚚 Descuento aplicado por volumen
                                        </span>
                                    </div>
                                </div>
                            ) : (
                                productPrice && (
                                    <div
                                        className="text-2xl md:text-3xl font-bold"
                                        style={{ color: tenant.branding.primaryColor || '#3b82f6' }}
                                    >
                                        {productPrice}
                                    </div>
                                )
                            )}
                        </div>

                        {/* Descripción Pro (Silicon Valley 2026 Style) */}
                        <div className="prose prose-slate max-w-none">
                            <div
                                className="text-slate-700 leading-relaxed text-lg md:text-xl text-center"
                                dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(finalDescription) }}
                            />
                        </div>

                        {/* Especificaciones con Checks (Si hay líneas con guiones) */}
                        {descriptionItems.some(item => item.isBullet) && (
                            <div className="bg-slate-50 rounded-2xl p-6 border border-slate-100 max-w-2xl mx-auto w-full">
                                <h3 className="text-center font-bold text-slate-800 mb-4 uppercase tracking-wider text-sm">
                                    Lo que obtienes
                                </h3>
                                <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    {descriptionItems.filter(item => item.isBullet).map((item, index) => (
                                        <li key={index} className="flex items-center gap-3">
                                            <CheckCircle
                                                className="h-5 w-5 flex-shrink-0"
                                                style={{ color: tenant.branding.primaryColor || '#22c55e' }}
                                            />
                                            <span className="text-slate-700 font-medium">
                                                {item.text}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        {/* Ficha de Calidad & Tallas de la Colección */}
                        {collection.resellerDetails && (collection.resellerDetails.adultSizes || collection.resellerDetails.material || collection.resellerDetails.sizeGuideDama || collection.resellerDetails.sizeGuideCaballero || collection.resellerDetails.sizeGuideNinos) && (
                            <div className="bg-slate-50/90 rounded-3xl p-5 border border-slate-200/60 shadow-xs max-w-2xl mx-auto w-full">
                                <h3 className="text-xs font-black uppercase tracking-[0.2em] mb-4 text-slate-800 flex items-center gap-2">
                                    <span>✦</span> Especificaciones y Tallas
                                </h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {collection.resellerDetails.adultSizes && (
                                        <div className="bg-white rounded-2xl p-3.5 border border-slate-100">
                                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                                                👔 Tallas Adulto
                                            </span>
                                            <span className="text-xs font-bold text-slate-800">
                                                {collection.resellerDetails.adultSizes}
                                            </span>
                                        </div>
                                    )}
                                    {collection.resellerDetails.kidsSizes && (
                                        <div className="bg-white rounded-2xl p-3.5 border border-slate-100">
                                            <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 block mb-1">
                                                👶 Tallas Niños
                                            </span>
                                            <span className="text-xs font-bold text-slate-800">
                                                {collection.resellerDetails.kidsSizes}
                                            </span>
                                        </div>
                                    )}
                                    {collection.resellerDetails.material && (
                                        <div className="bg-white rounded-2xl p-3.5 border border-slate-100">
                                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                                                🧵 Tela / Calidad
                                            </span>
                                            <span className="text-xs font-bold text-slate-800">
                                                {collection.resellerDetails.material}
                                            </span>
                                        </div>
                                    )}
                                    {collection.resellerDetails.printMethod && (
                                        <div className="bg-white rounded-2xl p-3.5 border border-slate-100">
                                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                                                🎨 Estampado
                                            </span>
                                            <span className="text-xs font-bold text-slate-800">
                                                {collection.resellerDetails.printMethod}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                {/* Botón Modal para Ver Guía de Medidas con Imagen */}
                                {(collection.resellerDetails.sizeGuideDama || collection.resellerDetails.sizeGuideCaballero || collection.resellerDetails.sizeGuideNinos || collection.resellerDetails.sizeGuideOversizeDama) && (
                                    <SizeGuideModal
                                        damaImage={collection.resellerDetails.sizeGuideDama}
                                        oversizeDamaImage={collection.resellerDetails.sizeGuideOversizeDama}
                                        caballeroImage={collection.resellerDetails.sizeGuideCaballero}
                                        ninosImage={collection.resellerDetails.sizeGuideNinos}
                                        primaryColor={tenant.branding?.primaryColor || '#25D366'}
                                    />
                                )}
                            </div>
                        )}

                        {/* Ubicación / Ubícanos */}
                        {showProductLocation && tenant.socialLinks.address && (
                            <div className="bg-white rounded-xl p-6 shadow-sm border border-slate-100 space-y-4">
                                <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2 border-b pb-2">
                                    <MapPin className="h-5 w-5 text-red-500" />
                                    Ubícanos
                                </h3>
                                <div className="space-y-3">
                                    <p className="text-slate-700 font-medium">
                                        {tenant.socialLinks.address}
                                    </p>

                                    {tenant.socialLinks.locationImage && (
                                        <div className="relative aspect-video rounded-lg overflow-hidden border border-slate-200">
                                            <img
                                                src={tenant.socialLinks.locationImage}
                                                alt="Mapa de ubicación"
                                                className="w-full h-full object-cover"
                                            />
                                        </div>
                                    )}

                                    {tenant.socialLinks.googleMapsLink && (
                                        <a
                                            href={tenant.socialLinks.googleMapsLink}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center justify-center w-full gap-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold py-3 rounded-xl transition-colors"
                                        >
                                            Ver en Google Maps <ExternalLink className="h-4 w-4" />
                                        </a>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Botón CTA principal */}
                        {tenant.socialLinks.whatsappLink && (
                            <div className="space-y-3 pt-4">
                                <WhatsAppButton
                                    href={tenant.socialLinks.whatsappLink}
                                    text={ctaText}
                                    productName={productName}
                                    tenantId={tenant._id.toString()}
                                    productId={product._id.toString()}
                                    collectionId={collection._id.toString()}
                                    variant="large"
                                    className="justify-center"
                                />
                                {ctaSubtext && (
                                    <p className="text-center text-sm text-slate-500">
                                        {ctaSubtext}
                                    </p>
                                )}
                            </div>
                        )}

                        {/* Nota de pie */}
                        {footerNote && (
                            <div
                                className="text-sm text-white p-4 rounded-xl text-center"
                                style={{
                                    background: `linear-gradient(135deg, ${tenant.branding.primaryColor || '#1e293b'}, ${tenant.branding.secondaryColor || '#0f172a'})`
                                }}
                            >
                                {footerNote}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* WhatsApp flotante */}
            {tenant.socialLinks.whatsappLink && (
                <WhatsAppButton
                    href={tenant.socialLinks.whatsappLink}
                    text=""
                    productName={productName}
                    tenantId={tenant._id.toString()}
                    productId={product._id.toString()}
                    variant="floating"
                />
            )}
        </div>
    );
}
