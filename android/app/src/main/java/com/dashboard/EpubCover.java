package com.dashboard;

import android.util.Xml;

import org.xmlpull.v1.XmlPullParser;
import org.xmlpull.v1.XmlPullParserException;

import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/** Reads an EPUB's declared cover from the archive without extracting files or loading web content. */
final class EpubCover {
    private static final int MAX_XML_BYTES = 4 * 1024 * 1024;

    private EpubCover() {}

    static byte[] readImage(File source, int maxImageBytes) throws IOException {
        try (ZipFile book = new ZipFile(source)) {
            String opfPath = packagePath(book);
            if (opfPath == null) return null;
            XmlPullParser opf = parser(readEntry(book, opfPath, MAX_XML_BYTES));
            if (opf == null) return null;

            String markedCover = null;
            String legacyId = null;
            String legacyCover = null;
            String coverPage = null;
            for (int event = opf.next(); event != XmlPullParser.END_DOCUMENT; event = opf.next()) {
                if (event != XmlPullParser.START_TAG) continue;
                switch (opf.getName()) {
                    case "meta":
                        if ("cover".equals(opf.getAttributeValue(null, "name"))) {
                            legacyId = opf.getAttributeValue(null, "content");
                        }
                        break;
                    case "item":
                        String properties = opf.getAttributeValue(null, "properties");
                        String href = opf.getAttributeValue(null, "href");
                        if (properties != null && hasCoverProperty(properties)) markedCover = href;
                        if (legacyId != null && legacyId.equals(opf.getAttributeValue(null, "id"))) {
                            legacyCover = href;
                        }
                        break;
                    case "reference":
                        if ("cover".equals(opf.getAttributeValue(null, "type"))) {
                            coverPage = opf.getAttributeValue(null, "href");
                        }
                        break;
                    default:
                        break;
                }
            }
            for (String href : new String[]{markedCover, legacyCover, coverPage}) {
                String path = resolvePath(opfPath, href);
                if (path == null) continue;
                byte[] image = readCoverResource(book, path, maxImageBytes);
                if (image != null) return image;
            }
            return null;
        } catch (XmlPullParserException e) {
            throw new IOException("Invalid EPUB metadata", e);
        }
    }

    private static boolean hasCoverProperty(String properties) {
        for (String property : properties.trim().split("\\s+")) {
            if ("cover-image".equals(property)) return true;
        }
        return false;
    }

    private static String packagePath(ZipFile book) throws IOException, XmlPullParserException {
        XmlPullParser container = parser(readEntry(book, "META-INF/container.xml", MAX_XML_BYTES));
        if (container == null) return null;
        for (int event = container.next(); event != XmlPullParser.END_DOCUMENT; event = container.next()) {
            if (event == XmlPullParser.START_TAG && "rootfile".equals(container.getName())) {
                return container.getAttributeValue(null, "full-path");
            }
        }
        return null;
    }

    private static byte[] readCoverResource(ZipFile book, String path, int maxImageBytes)
            throws IOException, XmlPullParserException {
        String lowerPath = path.toLowerCase(Locale.ROOT);
        if (!lowerPath.endsWith(".xhtml") && !lowerPath.endsWith(".html") &&
                !lowerPath.endsWith(".htm") && !lowerPath.endsWith(".svg")) {
            return readEntry(book, path, maxImageBytes);
        }

        // An EPUB 2 cover page often wraps a raster image in XHTML or SVG.
        XmlPullParser cover = parser(readEntry(book, path, MAX_XML_BYTES));
        if (cover == null) return null;
        for (int event = cover.next(); event != XmlPullParser.END_DOCUMENT; event = cover.next()) {
            if (event != XmlPullParser.START_TAG) continue;
            String href;
            if ("img".equals(cover.getName())) {
                href = cover.getAttributeValue(null, "src");
            } else if ("image".equals(cover.getName())) {
                href = cover.getAttributeValue(null, "href");
                if (href == null) {
                    href = cover.getAttributeValue("http://www.w3.org/1999/xlink", "href");
                }
            } else {
                continue;
            }
            byte[] image = readEntry(book, resolvePath(path, href), maxImageBytes);
            if (image != null) return image;
        }
        return null;
    }

    private static String resolvePath(String base, String href) {
        if (href == null || href.isEmpty()) return null;
        try {
            URI reference = new URI(href);
            if (reference.isAbsolute() || reference.getRawAuthority() != null) return null;
            // The archive entry name is a decoded ZIP path. Only the href is URL encoded.
            URI root = new URI(null, null, "/" + base, null);
            String resolved = root.resolve(reference).normalize().getPath();
            if (resolved == null || resolved.length() < 2 || resolved.startsWith("/../")) return null;
            return resolved.substring(1);
        } catch (URISyntaxException e) {
            return null;
        }
    }

    private static XmlPullParser parser(byte[] xml) throws XmlPullParserException {
        if (xml == null) return null;
        XmlPullParser parser = Xml.newPullParser();
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_NAMESPACES, true);
        parser.setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL, false);
        parser.setInput(new ByteArrayInputStream(xml), null);
        return parser;
    }

    private static byte[] readEntry(ZipFile book, String path, int limit) throws IOException {
        if (path == null) return null;
        ZipEntry entry = book.getEntry(path);
        if (entry == null || entry.isDirectory() || entry.getSize() <= 0 || entry.getSize() > limit) {
            return null;
        }
        byte[] bytes = new byte[(int) entry.getSize()];
        try (DataInputStream stream = new DataInputStream(book.getInputStream(entry))) {
            stream.readFully(bytes);
            return stream.read() == -1 ? bytes : null;
        }
    }
}
